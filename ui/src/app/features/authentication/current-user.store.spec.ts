import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AUTHORIZATION_HANDLER } from '@sbui/platform/authz';
import { ArcaptchaProvider } from './arcaptcha';
import { CurrentUserStore, authInterceptor, isProtectedUrl, safeReturnUrl } from './current-user.store';
import { agencyToken } from './testing';

let pending: HttpTestingController | undefined;

beforeEach(() => sessionStorage.clear());

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(withInterceptors([authInterceptor])),
      provideHttpClientTesting(),
      { provide: ArcaptchaProvider, useValue: { token: () => Promise.resolve('captcha-1') } },
      { provide: AUTHORIZATION_HANDLER, useValue: undefined },
    ],
  });
  pending = TestBed.inject(HttpTestingController);
  return {
    store: TestBed.inject(CurrentUserStore),
    http: TestBed.inject(HttpClient),
    backend: pending,
    router: TestBed.inject(Router),
  };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve));

describe('CurrentUserStore', () => {
  afterEach(() => pending?.verify());

  it('logs the agency in with the ARcaptcha token and reads the user from the token', async () => {
    const { store, backend } = setup();
    const login = store.login({ username: 'agency1', password: 'pw' });
    await flush();
    const request = backend.expectOne('/api/auth/agency/login');
    expect(request.request.body).toEqual({ username: 'agency1', password: 'pw', arcaptchaToken: 'captcha-1' });
    request.flush({ accessToken: agencyToken(), refreshToken: 'r1', expiresIn: 900, refreshExpiresIn: 28800 });
    await login;
    expect(store.authenticated()).toBe(true);
    expect(store.currentUser()?.displayName).toBe('Sky Travel');
    expect(store.currentUser()?.roles).toEqual(['agency']);
  });

  it('rejects a token that is not an agency token', async () => {
    const { store, backend } = setup();
    const login = store.login({ username: 'u', password: 'p' });
    await flush();
    backend.expectOne('/api/auth/agency/login').flush({ accessToken: agencyToken(900, 'BRANCH'), expiresIn: 900, refreshExpiresIn: 1 });
    await expect(login).rejects.toThrow('login.wrong-role');
    expect(store.authenticated()).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });

  it('lets a failed login reject and leaves no session', async () => {
    const { store, backend } = setup();
    const login = store.login({ username: 'u', password: 'bad' });
    await flush();
    backend.expectOne('/api/auth/agency/login').flush({ detail: 'x' }, { status: 401, statusText: 'Unauthorized' });
    await expect(login).rejects.toBeTruthy();
    expect(store.authenticated()).toBe(false);
  });

  it('restores the session from storage and reads the user without a request', async () => {
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: agencyToken(), refreshToken: 'r1' }));
    const { store } = setup();
    const user = await store.getUserInfo();
    expect(user?.displayName).toBe('Sky Travel');
    expect(store.authenticated()).toBe(true);
  });

  it('ignores corrupt stored sessions', async () => {
    sessionStorage.setItem('asanzeman.agency.session', '{not json');
    const { store } = setup();
    expect(store.accessToken()).toBeNull();
    expect(await store.getUserInfo()).toBeNull();
  });

  it('refreshes an expired token before answering', async () => {
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: agencyToken(-60), refreshToken: 'r1' }));
    const { store, backend } = setup();
    const info = store.getUserInfo();
    await flush();
    const request = backend.expectOne('/api/auth/refresh');
    expect(request.request.body).toEqual({ refreshToken: 'r1' });
    request.flush({ accessToken: agencyToken(), refreshToken: 'r2', expiresIn: 900, refreshExpiresIn: 100 });
    expect((await info)?.displayName).toBe('Sky Travel');
    expect(JSON.parse(sessionStorage.getItem('asanzeman.agency.session') ?? '{}').refreshToken).toBe('r2');
  });

  it('ends the session when the refresh is refused', async () => {
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: agencyToken(-60), refreshToken: 'r1' }));
    const { store, backend } = setup();
    const info = store.getUserInfo();
    await flush();
    backend.expectOne('/api/auth/refresh').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await info).toBeNull();
    expect(store.accessToken()).toBeNull();
  });

  it('cannot refresh without a refresh token', async () => {
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: agencyToken(-60), refreshToken: null }));
    const { store } = setup();
    expect(await store.getUserInfo()).toBeNull();
  });

  it('shares one refresh request between concurrent callers', async () => {
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: agencyToken(-60), refreshToken: 'r1' }));
    const { store, backend } = setup();
    const first = store.refresh();
    const second = store.refresh();
    await flush();
    backend.expectOne('/api/auth/refresh').flush({ accessToken: agencyToken(), refreshToken: 'r2', expiresIn: 900, refreshExpiresIn: 100 });
    expect(await first).toBe(true);
    expect(await second).toBe(true);
  });

  it('drops a stored token that is not an agency token', async () => {
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: agencyToken(900, 'ADMIN'), refreshToken: null }));
    const { store } = setup();
    expect(await store.getUserInfo()).toBeNull();
    expect(store.accessToken()).toBeNull();
  });

  it('logs out on the server and clears the session even when the server fails', async () => {
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: agencyToken(), refreshToken: 'r1' }));
    const { store, backend, router } = setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await store.getUserInfo();
    const done = store.logout();
    backend.expectOne('/api/auth/logout').flush({}, { status: 500, statusText: 'Server Error' });
    await done;
    expect(store.authenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('logs out locally when there is no session', async () => {
    const { store, router } = setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    await store.logout();
    expect(navigate).toHaveBeenCalledWith('/login');
  });
});

describe('authInterceptor', () => {
  afterEach(() => pending?.verify());

  it('adds the bearer token to API calls only', async () => {
    const token = agencyToken();
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: token, refreshToken: 'r1' }));
    const { http, backend } = setup();
    http.get('/api/agency/requests').subscribe();
    http.get('https://other.example/api/x').subscribe();
    expect(backend.expectOne('/api/agency/requests').request.headers.get('Authorization')).toBe('Bearer ' + token);
    expect(backend.expectOne('https://other.example/api/x').request.headers.has('Authorization')).toBe(false);
  });

  it('refreshes once on a 401 and repeats the call with the new token', async () => {
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: agencyToken(), refreshToken: 'r1' }));
    const { http, backend } = setup();
    const result = new Promise((resolve) => http.get('/api/agency/profile').subscribe(resolve));
    backend.expectOne('/api/agency/profile').flush({}, { status: 401, statusText: 'Unauthorized' });
    await flush();
    const fresh = agencyToken(1800);
    backend.expectOne('/api/auth/refresh').flush({ accessToken: fresh, refreshToken: 'r2', expiresIn: 1800, refreshExpiresIn: 100 });
    await flush();
    const retry = backend.expectOne('/api/agency/profile');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer ' + fresh);
    retry.flush({ name: 'ok' });
    expect(await result).toEqual({ name: 'ok' });
  });

  it('ends the session and goes to login when the refresh fails', async () => {
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: agencyToken(), refreshToken: 'r1' }));
    const { http, backend, router, store } = setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const failure = new Promise((resolve) => http.get('/api/agency/profile').subscribe({ error: resolve }));
    backend.expectOne('/api/agency/profile').flush({}, { status: 401, statusText: 'Unauthorized' });
    await flush();
    backend.expectOne('/api/auth/refresh').flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await failure).toBeTruthy();
    expect(store.accessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('passes other errors through untouched', async () => {
    sessionStorage.setItem('asanzeman.agency.session', JSON.stringify({ accessToken: agencyToken(), refreshToken: 'r1' }));
    const { http, backend, store } = setup();
    const failure = new Promise<{ status: number }>((resolve) => http.get('/api/agency/profile').subscribe({ error: resolve }));
    backend.expectOne('/api/agency/profile').flush({}, { status: 409, statusText: 'Conflict' });
    expect((await failure).status).toBe(409);
    expect(store.authenticated()).toBe(false); // user not read yet, token untouched
    expect(store.accessToken()).not.toBeNull();
  });
});

describe('isProtectedUrl', () => {
  it('protects the API except login and refresh', () => {
    expect(isProtectedUrl('/api/agency/requests', '/api')).toBe(true);
    expect(isProtectedUrl('/api/auth/logout', '/api')).toBe(true);
    expect(isProtectedUrl('/api/auth/agency/login', '/api')).toBe(false);
    expect(isProtectedUrl('/api/auth/refresh', '/api')).toBe(false);
    expect(isProtectedUrl('/other', '/api')).toBe(false);
  });
});

describe('safeReturnUrl', () => {
  it('keeps local paths and rejects everything else', () => {
    expect(safeReturnUrl('/home', '/x')).toBe('/home');
    expect(safeReturnUrl('//evil.example', '/x')).toBe('/x');
    expect(safeReturnUrl('http://evil.example', '/x')).toBe('/x');
    expect(safeReturnUrl('/a\\b', '/x')).toBe('/x');
    expect(safeReturnUrl(null, '/x')).toBe('/x');
  });
});
