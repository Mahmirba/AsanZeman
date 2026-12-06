import { HttpClient, HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import type { PlatformAccessRequirement } from '@sbui/platform';
import { AuthorizationService, type AuthorizationLoader } from '@sbui/platform/authz';
import { catchError, firstValueFrom, from, switchMap, throwError } from 'rxjs';
import { API_URL } from '@asanzeman/shared/api/api-url';
import { ArcaptchaProvider } from '@asanzeman/shared/auth/arcaptcha';
import { jwtClaims, tokenExpired } from '@asanzeman/shared/auth/jwt';

export const LOGIN_PATH = '/login';
export const HOME_PATH = '/requests/issuance';

export type BankRole = 'branch' | 'admin';

/** A signed-in bank user, read from the access token: the backend has no user-info endpoint (D5). */
export interface BankUser {
  readonly id: string;
  /** The user name, as the backend writes it in `lockedBy`. */
  readonly name: string;
  readonly role: BankRole;
  readonly branchCode: string;
}

/** POST /auth/bank/login body (BankLoginRequest, without the ARcaptcha token). */
export interface BankCredentials {
  readonly username: string;
  readonly password: string;
}

interface TokenResponse {
  readonly accessToken: string;
  readonly refreshToken?: string;
}

interface StoredSession {
  readonly accessToken: string;
  readonly refreshToken: string | null;
}

/** Not the public app's key: the two apps never share a session, even on one host. */
const storageKey = 'asanzeman.bank.session';
const roles: Readonly<Record<string, BankRole>> = { BRANCH: 'branch', ADMIN: 'admin' };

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

/** The bank user of a token, or null for any other role (an agency or customer token is no bank session). */
export function bankUserFromToken(token: string): BankUser | null {
  const claims = jwtClaims(token);
  const role = roles[String(claims?.['role'])];
  if (!claims || !role) return null;
  return {
    id: String(claims['uid'] ?? ''),
    name: String(claims['sub'] ?? ''),
    role,
    branchCode: String(claims['branch_code'] ?? ''),
  };
}

/** Owns the bank session: sign-in, refresh with rotation (D7), sign-out. */
@Injectable({ providedIn: 'root' })
export class BankSessionStore {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);
  private readonly router = inject(Router);
  private readonly captcha = inject(ArcaptchaProvider);
  private readonly session = signal<StoredSession | null>(storedSession());
  private readonly userSignal = signal<BankUser | null>(null);
  private refreshing: Promise<boolean> | undefined;

  readonly accessToken = computed(() => this.session()?.accessToken ?? null);
  readonly user = this.userSignal.asReadonly();
  readonly isAdmin = computed(() => this.userSignal()?.role === 'admin');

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
    this.userSignal.set(null);
  }

  private accept(response: TokenResponse): boolean {
    const user = bankUserFromToken(response.accessToken);
    if (!user) return false;
    this.save({ accessToken: response.accessToken, refreshToken: response.refreshToken ?? null });
    this.userSignal.set(user);
    return true;
  }

  /** ARcaptcha first, then AAA and personnelInfo on the backend (D33, D37). */
  async login(credentials: BankCredentials): Promise<void> {
    this.clear();
    const arcaptchaToken = await this.captcha.token();
    const response = await firstValueFrom(
      this.http.post<TokenResponse>(this.api + '/auth/bank/login', { ...credentials, arcaptchaToken }),
    );
    if (!this.accept(response)) {
      this.clear();
      throw new Error('login.wrong-role');
    }
  }

  /** Rotate the refresh token; concurrent callers share one request. False means the session is over. */
  refresh(): Promise<boolean> {
    if (this.refreshing) return this.refreshing;
    const refreshToken = this.session()?.refreshToken;
    if (!refreshToken) return Promise.resolve(false);
    const request = firstValueFrom(this.http.post<TokenResponse>(this.api + '/auth/refresh', { refreshToken }))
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

  /** The signed-in user, refreshing an expired token first; null without a valid session. */
  async current(): Promise<BankUser | null> {
    const session = this.session();
    if (!session) return null;
    if (tokenExpired(session.accessToken) && !(await this.refresh())) return null;
    const user = bankUserFromToken(this.session()?.accessToken ?? '');
    if (!user) {
      this.clear();
      return null;
    }
    this.userSignal.set(user);
    return user;
  }

  async logout(): Promise<void> {
    try {
      if (this.accessToken()) await firstValueFrom(this.http.post(this.api + '/auth/logout', {}));
    } catch {
      /* The session is dropped here even if the server cannot be reached. */
    } finally {
      this.clear();
      await this.router.navigateByUrl(LOGIN_PATH);
    }
  }
}

/** Bridges the session to sbui's authorization, which the routes and the menu use. */
export function authorizationLoader(): AuthorizationLoader {
  const session = inject(BankSessionStore);
  return {
    context: computed(() => {
      const user = session.user();
      return user ? { userId: user.id, roles: [user.role], permissions: [] } : null;
    }),
    load: async () => {
      await session.current();
    },
  };
}

/** Sign-in and refresh carry no bearer token; everything else under the API base does. */
export function isProtectedUrl(url: string, api: string): boolean {
  const open = ['/auth/bank/login', '/auth/refresh'];
  return url.startsWith(api + '/') && !open.some((path) => url === api + path);
}

/** Adds the token to our own API calls; a 401 tries one refresh, then ends the session. */
export const bankAuthInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(BankSessionStore);
  const api = inject(API_URL);
  const router = inject(Router);
  const token = session.accessToken();
  if (!isProtectedUrl(request.url, api) || !token) return next(request);
  const withToken = (value: string) => request.clone({ setHeaders: { Authorization: 'Bearer ' + value } });
  return next(withToken(token)).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || session.accessToken() !== token) {
        return throwError(() => error);
      }
      return from(session.refresh()).pipe(
        switchMap((ok) => {
          const fresh = session.accessToken();
          if (ok && fresh) return next(withToken(fresh));
          session.clear();
          void router.navigateByUrl(LOGIN_PATH);
          return throwError(() => error);
        }),
      );
    }),
  );
};

/** A page needs a bank session, and the role in its route data (an admin page refuses a branch user). */
export const bankAuthGuard: CanActivateFn = async (route, state) => {
  const session = inject(BankSessionStore);
  const authorization = inject(AuthorizationService);
  const router = inject(Router);
  const user = await session.current();
  if (!user) return router.createUrlTree([LOGIN_PATH], { queryParams: { returnUrl: state.url } });
  const requirement = route.data['access'] as PlatformAccessRequirement | undefined;
  return authorization.allows(requirement) ? true : router.createUrlTree([HOME_PATH], { queryParams: { denied: 'true' } });
};

/** The sign-in page is only for someone without a valid session. */
export const bankGuestGuard: CanActivateFn = async () => {
  const session = inject(BankSessionStore);
  const router = inject(Router);
  if (!session.accessToken()) return true;
  return (await session.current()) ? router.parseUrl(HOME_PATH) : true;
};
