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
import { catchError, firstValueFrom, throwError } from 'rxjs';
import type {
  TokenAuthCredentials,
  TokenAuthSession,
  CurrentUser,
} from '@sbui/templates';

/** Override this token in app.config.ts with your existing authentication API base URL. */
export const AUTH_API_URL = new InjectionToken<string>('AUTH_API_URL', {
  providedIn: 'root',
  factory: () => 'http://127.0.0.1:4310/api/auth',
});
export const AUTH_LOGIN_PATH = new InjectionToken<string>('AUTH_LOGIN_PATH', {
  providedIn: 'root',
  factory: () => '/login',
});
export const AUTH_HOME_PATH = new InjectionToken<string>('AUTH_HOME_PATH', {
  providedIn: 'root',
  factory: () => '/home',
});
// Give sibling applications distinct keys if they share an origin but use separate sessions.
const storageKey = 'generated-app.auth-token';

function storedToken(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(storageKey) || null;
  } catch {
    return null;
  }
}

/** Owns session identity; effective roles and permissions come from getUserInfo, never UI defaults. */
@Injectable({ providedIn: 'root' })
export class CurrentUserStore {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(AUTH_API_URL);
  private readonly router = inject(Router);
  private readonly loginPath = inject(AUTH_LOGIN_PATH);
  private readonly token = signal<string | null>(storedToken());
  private readonly user = signal<CurrentUser | null>(null);
  readonly accessToken = this.token.asReadonly();
  readonly currentUser = this.user.asReadonly();
  readonly authenticated = computed(
    () => this.user() !== null && this.token() !== null,
  );

  // Discard responses belonging to a session that has since logged out or switched users.
  private revision = 0;
  private pendingUser: Promise<CurrentUser | null> | undefined;

  private saveToken(token: string | null): void {
    this.token.set(token);
    try {
      if (token) globalThis.sessionStorage?.setItem(storageKey, token);
      else globalThis.sessionStorage?.removeItem(storageKey);
    } catch {
      /* In-memory sessions still work when storage is unavailable. */
    }
  }

  clear(): void {
    this.revision++;
    this.pendingUser = undefined;
    this.saveToken(null);
    this.user.set(null);
  }

  async login(credentials: TokenAuthCredentials): Promise<void> {
    this.clear();
    const revision = this.revision;
    const session = await firstValueFrom(
      this.http.post<TokenAuthSession>(this.apiUrl + '/login', credentials),
    );
    if (revision !== this.revision) return;
    this.saveToken(session.tokens.accessToken);
    try {
      await this.getUserInfo();
    } catch (error) {
      if (revision === this.revision) this.clear();
      throw error;
    }
  }

  /** Revalidate identity and revoke old grants while loading; concurrent callers share the request. */
  async getUserInfo(): Promise<CurrentUser | null> {
    if (this.pendingUser) return this.pendingUser;
    const token = this.token();
    const revision = this.revision;
    if (!token) return null;
    const previous = this.user();
    this.user.set(previous ? { ...previous, roles: [], permissions: [] } : null);
    const request = firstValueFrom(this.http.get<CurrentUser>(this.apiUrl + '/getUserInfo'))
      .then((user) => {
        if (revision !== this.revision || this.token() !== token) return null;
        this.user.set(user);
        return user;
      }).finally(() => { if (revision === this.revision) this.pendingUser = undefined; });
    this.pendingUser = request;
    return request;
  }

  async logout(): Promise<void> {
    const request = this.token() ? firstValueFrom(this.http.post(this.apiUrl + '/logout', {})) : Promise.resolve();
    this.clear();
    try { await request; }
    finally { await this.router.navigateByUrl(this.loginPath); }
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

// Attach credentials only to this API; external URLs must never receive the session token.
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const auth = inject(CurrentUserStore);
  const apiUrl = inject(AUTH_API_URL);
  const router = inject(Router);
  const loginPath = inject(AUTH_LOGIN_PATH);
  const token = auth.accessToken();
  // Match the configured API boundary; never send tokens to unrelated origins.
  const protectedRequest =
    request.url.startsWith(apiUrl + '/') && request.url !== apiUrl + '/login';
  if (!protectedRequest || !token) return next(request);
  return next(
    request.clone({ setHeaders: { Authorization: 'Bearer ' + token } }),
  ).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        auth.accessToken() === token
      ) {
        auth.clear();
        void router.navigateByUrl(loginPath);
      }
      return throwError(() => error);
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
  const denied = () => router.createUrlTree([homePath], { queryParams: { denied: 'true' } });
  try {
    const user = await auth.getUserInfo();
    if (!user) return login();
    if (!access.can(requirement)) {
      return router.createUrlTree([homePath], {
        queryParams: { denied: 'true' },
      });
    }
    return true;
  } catch {
    if (!auth.authenticated()) return login();
    // Permission-free identity pages remain available; protected pages fail closed.
    // getUserInfo revoked grants; only a matching 401 clears the session.
    return access.can(requirement) ? true : denied();
  }
};

/** Login is only available without a server-validated session. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(CurrentUserStore);
  const router = inject(Router);
  const homePath = inject(AUTH_HOME_PATH);
  if (auth.authenticated()) return router.parseUrl(homePath);
  if (!auth.accessToken()) return true;
  try {
    return (await auth.getUserInfo()) ? router.parseUrl(homePath) : true;
  } catch {
    return auth.authenticated() ? router.parseUrl(homePath) : true;
  }
};

export function safeReturnUrl(value: string | null, fallback: string): string {
  return value &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !/[\\\r\n]/u.test(value)
    ? value
    : fallback;
}
