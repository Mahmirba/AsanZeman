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

const storageKey = 'asanzeman.agency.session';
const AGENCY_ROLE = 'AGENCY';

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
  if (!claims || claims['role'] !== AGENCY_ROLE) return null;
  return {
    id: String(claims['uid'] ?? ''),
    displayName: String(claims['sub'] ?? ''),
    email: '',
    roles: ['agency'],
    permissions: [],
  } as CurrentUser;
}

/** Owns the session; identity comes from the backend-issued token, never from UI defaults. */
@Injectable({ providedIn: 'root' })
export class CurrentUserStore {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);
  private readonly router = inject(Router);
  private readonly loginPath = inject(AUTH_LOGIN_PATH);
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

  async login(credentials: AgencyCredentials): Promise<void> {
    this.clear();
    const arcaptchaToken = await this.captcha.token();
    const response = await firstValueFrom(
      this.http.post<TokenResponse>(this.api + '/auth/agency/login', { ...credentials, arcaptchaToken }),
    );
    if (!this.accept(response)) this.clear();
    if (!this.authenticated()) throw new Error('login.wrong-role');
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
    const request = this.accessToken()
      ? firstValueFrom(this.http.post(this.api + '/auth/logout', {}))
      : Promise.resolve();
    try {
      await request;
    } catch {
      /* The session is dropped locally even if the server cannot be reached. */
    } finally {
      this.clear();
      await this.router.navigateByUrl(this.loginPath);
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
  return url.startsWith(api + '/') && url !== api + '/auth/agency/login' && url !== api + '/auth/refresh';
}

// Attach the token only to our own API; a 401 first tries one refresh, then ends the session.
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(CurrentUserStore);
  const api = inject(API_URL);
  const router = inject(Router);
  const loginPath = inject(AUTH_LOGIN_PATH);
  const token = auth.accessToken();
  if (!isProtectedUrl(request.url, api) || !token) return next(request);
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
  const loginPath = inject(AUTH_LOGIN_PATH);
  const homePath = inject(AUTH_HOME_PATH);
  const login = () =>
    router.createUrlTree([loginPath], {
      queryParams: { returnUrl: state.url },
    });
  const requirement: PlatformAccessRequirement | undefined =
    Object.hasOwn(route.data, 'access') ? route.data['access'] :
    (route.data['roles'] ? { roles: route.data['roles'] } : undefined);
  const user = await auth.getUserInfo();
  if (!user) return login();
  if (!access.can(requirement)) {
    return router.createUrlTree([homePath], { queryParams: { denied: 'true' } });
  }
  return true;
};

/** Login is only available without a valid session. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(CurrentUserStore);
  const router = inject(Router);
  const homePath = inject(AUTH_HOME_PATH);
  if (!auth.accessToken()) return true;
  return (await auth.getUserInfo()) ? router.parseUrl(homePath) : true;
};

export function safeReturnUrl(value: string | null, fallback: string): string {
  return value &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !/[\\\r\n]/u.test(value)
    ? value
    : fallback;
}
