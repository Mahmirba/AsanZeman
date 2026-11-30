import {
  normalizeLegacyPermission,
  type PlatformAccessRequirement,
} from '@sbui/platform';
import { AuthorizationService, AUTHORIZATION_HANDLER, type AuthorizationLoader } from '@sbui/platform/authz';
import {
  computed,
  inject,
  Injectable,
  InjectionToken,
  signal,
} from '@angular/core';
import {
  HttpClient,
  HttpErrorResponse,
  type HttpInterceptorFn,
} from '@angular/common/http';
import { Router, type CanActivateFn } from '@angular/router';
import { catchError, from, firstValueFrom, switchMap, throwError } from 'rxjs';
import type { CurrentUser } from '@sbui/templates';
import { ArcaptchaProvider } from './arcaptcha';
import { jwtClaims, tokenExpired } from './jwt';

/** Base of the backend API. The dev server proxies /api to the backend (proxy.conf.json). */
export const API_URL = new InjectionToken<string>('API_URL', {
  providedIn: 'root',
  factory: () => '/api',
});
export const AUTH_LOGIN_PATH = new InjectionToken<string>('AUTH_LOGIN_PATH', {
  providedIn: 'root',
  factory: () => '/login',
});
export const AUTH_HOME_PATH = new InjectionToken<string>('AUTH_HOME_PATH', {
  providedIn: 'root',
  factory: () => '/requests',
});

/** The customer panel lives under /customer; everything else is the agency panel. */
export const CUSTOMER_LOGIN_PATH = '/customer/login';
export const CUSTOMER_HOME_PATH = '/customer/requests';

export type Panel = 'agency' | 'customer';

/** Which panel a URL belongs to. */
export function panelOfUrl(url: string): Panel {
  return /^\/customer(?:[/?#]|$)/u.test(url) ? 'customer' : 'agency';
}

/** The role names the backend puts in the token, and the lower-case role the UI uses. */
const ROLES: Readonly<Record<string, Panel>> = { AGENCY: 'agency', CUSTOMER: 'customer' };

/** POST /auth/customer/login response: the code was sent; it is good for `expiresInSeconds`. */
export interface OtpChallenge {
  readonly challengeId: string;
  readonly expiresInSeconds: number;
}

/** POST /auth/agency/login body (docs/api/openapi.yaml, BankLoginRequest). */
export interface AgencyCredentials {
  readonly username: string;
  readonly password: string;
}

/** POST /auth/agency/login and /auth/refresh response (TokenResponse). */
interface TokenResponse {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly expiresIn: number;
  readonly refreshExpiresIn: number;
}

interface StoredSession {
  readonly accessToken: string;
  readonly refreshToken: string | null;
}

const storageKey = 'asanzeman.session';

function storedSession(): StoredSession | null {
  try {
    const raw = globalThis.sessionStorage?.getItem(storageKey);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredSession>;
    return typeof value.accessToken === 'string'
      ? { accessToken: value.accessToken, refreshToken: value.refreshToken ?? null }
      : null;
  } catch {
    return null;
  }
}

/** The user is read from the access token's claims: the backend has no user-info endpoint (D5). */
function userFromToken(token: string): CurrentUser | null {
  const claims = jwtClaims(token);
  const role = ROLES[String(claims?.['role'])];
  if (!claims || !role) return null;
  return {
    id: String(claims['uid'] ?? ''),
    displayName: String(claims['sub'] ?? ''),
    email: '',
    roles: [role],
    permissions: [],
  } as CurrentUser;
}

/** Owns the session; identity comes from the backend-issued token, never from UI defaults. */
@Injectable({ providedIn: 'root' })
export class CurrentUserStore {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);
  private readonly router = inject(Router);
  private readonly loginPathAgency = inject(AUTH_LOGIN_PATH);
  private readonly homePathAgency = inject(AUTH_HOME_PATH);
  private readonly captcha = inject(ArcaptchaProvider);
  private readonly session = signal<StoredSession | null>(storedSession());
  private readonly user = signal<CurrentUser | null>(null);
  readonly accessToken = computed(() => this.session()?.accessToken ?? null);
  readonly currentUser = this.user.asReadonly();
  readonly authenticated = computed(() => this.user() !== null && this.session() !== null);

  private refreshing: Promise<boolean> | undefined;

  private save(session: StoredSession | null): void {
    this.session.set(session);
    try {
      if (session) globalThis.sessionStorage?.setItem(storageKey, JSON.stringify(session));
      else globalThis.sessionStorage?.removeItem(storageKey);
    } catch {
      /* An in-memory session still works when storage is unavailable. */
    }
  }

  clear(): void {
    this.refreshing = undefined;
    this.save(null);
    this.user.set(null);
  }

  private accept(response: TokenResponse): boolean {
    const user = userFromToken(response.accessToken);
    if (!user) return false;
    this.save({ accessToken: response.accessToken, refreshToken: response.refreshToken ?? null });
    this.user.set(user);
    return true;
  }

  /** The panel of the signed-in user (null when nobody is signed in). */
  readonly panel = computed<Panel | null>(() => (this.user()?.roles?.[0] as Panel | undefined) ?? null);

  /** Where this user signs in, and where they land: by their role, or by the panel of `url` when signed out. */
  loginPath(url?: string): string {
    const panel = this.panel() ?? (url ? panelOfUrl(url) : 'agency');
    return panel === 'customer' ? CUSTOMER_LOGIN_PATH : this.loginPathAgency;
  }

  homePath(): string {
    return this.panel() === 'customer' ? CUSTOMER_HOME_PATH : this.homePathAgency;
  }

  async login(credentials: AgencyCredentials): Promise<void> {
    this.clear();
    const arcaptchaToken = await this.captcha.token();
    const response = await firstValueFrom(
      this.http.post<TokenResponse>(this.api + '/auth/agency/login', { ...credentials, arcaptchaToken }),
    );
    if (!this.accept(response) || this.panel() !== 'agency') {
      this.clear();
      throw new Error('login.wrong-role');
    }
  }

  /** Customer sign-in, step 1: the password is checked and the backend sends a code to the customer's mobile. */
  async startCustomerLogin(credentials: AgencyCredentials): Promise<OtpChallenge> {
    this.clear();
    const arcaptchaToken = await this.captcha.token();
    return firstValueFrom(this.http.post<OtpChallenge>(this.api + '/auth/customer/login', { ...credentials, arcaptchaToken }));
  }

  /** Customer sign-in, step 2: the code. The session is one token with no refresh token (D7, D53). */
  async verifyCustomerCode(challengeId: string, code: string): Promise<void> {
    const response = await firstValueFrom(this.http.post<TokenResponse>(this.api + '/auth/customer/otp/verify', { challengeId, code }));
    if (!this.accept(response) || this.panel() !== 'customer') {
      this.clear();
      throw new Error('login.wrong-role');
    }
  }

  /** Rotate the refresh token; concurrent callers share one request. False means the session is over. */
  refresh(): Promise<boolean> {
    if (this.refreshing) return this.refreshing;
    const refreshToken = this.session()?.refreshToken;
    if (!refreshToken) return Promise.resolve(false);
    const request = firstValueFrom(
      this.http.post<TokenResponse>(this.api + '/auth/refresh', { refreshToken }),
    )
      .then((response) => this.accept(response))
      .catch(() => false)
      .then((ok) => {
        if (!ok) this.clear();
        return ok;
      })
      .finally(() => {
        this.refreshing = undefined;
      });
    this.refreshing = request;
    return request;
  }

  /** Current identity, refreshing an expired token first. Null when there is no valid session. */
  async getUserInfo(): Promise<CurrentUser | null> {
    const session = this.session();
    if (!session) return null;
    if (tokenExpired(session.accessToken) && !(await this.refresh())) return null;
    const user = this.user() ?? userFromToken(this.session()?.accessToken ?? '');
    if (!user) {
      this.clear();
      return null;
    }
    this.user.set(user);
    return user;
  }

  async logout(): Promise<void> {
    const loginPath = this.loginPath();
    const request = this.accessToken()
      ? firstValueFrom(this.http.post(this.api + '/auth/logout', {}))
      : Promise.resolve();
    try {
      await request;
    } catch {
      /* The session is dropped locally even if the server cannot be reached. */
    } finally {
      this.clear();
      await this.router.navigateByUrl(loginPath);
    }
  }
}

/** Compatibility name for existing application policy providers. */
export const PERMISSION_HANDLER = AUTHORIZATION_HANDLER;

/** Bridge the existing identity signal to Platform authorization without a second user request API. */
export function authorizationLoader(): AuthorizationLoader {
  const auth = inject(CurrentUserStore);
  return {
    context: computed(() => {
      const user = auth.currentUser();
      return user ? { userId: user.id, roles: user.roles ?? [], permissions: (user.permissions ?? []).map(normalizeLegacyPermission) } : null;
    }),
    load: async () => { await auth.getUserInfo(); },
  };
}

@Injectable({ providedIn: 'root' })
export class AccessControl {
  private readonly authorization = inject(AuthorizationService);
  can(requirement?: PlatformAccessRequirement, context?: Readonly<Record<string, unknown>>): boolean {
    return this.authorization.allows(requirement, context);
  }
  run<T>(requirement: PlatformAccessRequirement | undefined, action: () => T, context?: Readonly<Record<string, unknown>>): T | undefined {
    return this.can(requirement, context) ? action() : undefined;
  }
}

/** Login and refresh carry no bearer token; everything else under the API base does. */
export function isProtectedUrl(url: string, api: string): boolean {
  const open = ['/auth/agency/login', '/auth/customer/login', '/auth/customer/otp/verify', '/auth/refresh'];
  return url.startsWith(api + '/') && !open.some((path) => url === api + path);
}

// Attach the token only to our own API; a 401 first tries one refresh, then ends the session.
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(CurrentUserStore);
  const api = inject(API_URL);
  const router = inject(Router);
  const token = auth.accessToken();
  if (!isProtectedUrl(request.url, api) || !token) return next(request);
  const loginPath = auth.loginPath(); // by the role of the session that is ending, read before it is cleared
  const withToken = (value: string) => request.clone({ setHeaders: { Authorization: 'Bearer ' + value } });
  return next(withToken(token)).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || auth.accessToken() !== token) {
        return throwError(() => error);
      }
      return from(auth.refresh()).pipe(
        switchMap((ok) => {
          const fresh = auth.accessToken();
          if (ok && fresh) return next(withToken(fresh));
          auth.clear();
          void router.navigateByUrl(loginPath);
          return throwError(() => error);
        }),
      );
    }),
  );
};

export const authGuard: CanActivateFn = async (route, state) => {
  const access = inject(AccessControl);
  const auth = inject(CurrentUserStore);
  const router = inject(Router);
  const login = () =>
    router.createUrlTree([auth.loginPath(state.url)], {
      queryParams: { returnUrl: state.url },
    });
  const requirement: PlatformAccessRequirement | undefined =
    Object.hasOwn(route.data, 'access') ? route.data['access'] :
    (route.data['roles'] ? { roles: route.data['roles'] } : undefined);
  const user = await auth.getUserInfo();
  if (!user) return login();
  if (!access.can(requirement)) {
    // a signed-in user of the other panel goes to their own home, not back here
    return router.createUrlTree([auth.homePath()], { queryParams: { denied: 'true' } });
  }
  return true;
};

/** Login is only available without a valid session. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(CurrentUserStore);
  const router = inject(Router);
  if (!auth.accessToken()) return true;
  return (await auth.getUserInfo()) ? router.parseUrl(auth.homePath()) : true;
};

export function safeReturnUrl(value: string | null, fallback: string): string {
  return value &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !/[\\\r\n]/u.test(value)
    ? value
    : fallback;
}
