import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ArcaptchaProvider } from '@asanzeman/shared/auth/arcaptcha';
import { BankSessionStore, bankAuthInterceptor, bankUserFromToken, isProtectedUrl } from './bank-session.store';
import { bankToken } from './testing';

let backend: HttpTestingController | undefined;

beforeEach(() => sessionStorage.clear());

function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(withInterceptors([bankAuthInterceptor])),
      provideHttpClientTesting(),
      { provide: ArcaptchaProvider, useValue: { token: () => Promise.resolve('captcha-1') } },
    ],
  });
  backend = TestBed.inject(HttpTestingController);
  return { store: TestBed.inject(BankSessionStore), http: TestBed.inject(HttpClient), backend, router: TestBed.inject(Router) };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve));

describe('BankSessionStore', () => {
  afterEach(() => backend?.verify());

  it('reads a bank user from a BRANCH or ADMIN token, and nobody from an agency or customer token', () => {
    expect(bankUserFromToken(bankToken('BRANCH'))).toEqual({ id: 'u-1', name: 'ali', role: 'branch', branchCode: '0123' });
    expect(bankUserFromToken(bankToken('ADMIN'))?.role).toBe('admin');
    expect(bankUserFromToken(bankToken('AGENCY'))).toBeNull();
    expect(bankUserFromToken('not-a-token')).toBeNull();
  });

  it('signs in with the ARcaptcha token and keeps the session under its own key', async () => {
    const { store, backend } = setup();
    const login = store.login({ username: 'ali', password: 'pw' });
    await flush();
    const request = backend.expectOne('/api/auth/bank/login');
    expect(request.request.body).toEqual({ username: 'ali', password: 'pw', arcaptchaToken: 'captcha-1' });
    request.flush({ accessToken: bankToken(), refreshToken: 'r1' });
    await login;
    expect(store.user()?.name).toBe('ali');
    expect(store.isAdmin()).toBe(false);
    expect(sessionStorage.getItem('asanzeman.bank.session')).toContain('r1');
    expect(sessionStorage.getItem('asanzeman.session')).toBeNull();
  });

  it('refuses a token of another role', async () => {
    const { store, backend } = setup();
    const login = store.login({ username: 'x', password: 'pw' });
    await flush();
    backend.expectOne('/api/auth/bank/login').flush({ accessToken: bankToken('AGENCY') });
    await expect(login).rejects.toThrow('login.wrong-role');
    expect(store.accessToken()).toBeNull();
  });

  it('adds the token to API calls, refreshes once on a 401 and retries', async () => {
    sessionStorage.setItem('asanzeman.bank.session', JSON.stringify({ accessToken: bankToken(), refreshToken: 'r1' }));
    const { http, backend } = setup();
    let body: unknown;
    http.get('/api/branch/requests').subscribe((value) => (body = value));
    const first = backend.expectOne('/api/branch/requests');
    expect(first.request.headers.get('Authorization')).toMatch(/^Bearer /u);
    first.flush({}, { status: 401, statusText: 'Unauthorized' });
    const refresh = backend.expectOne('/api/auth/refresh');
    expect(refresh.request.body).toEqual({ refreshToken: 'r1' });
    refresh.flush({ accessToken: bankToken('BRANCH', 900, 'ali2'), refreshToken: 'r2' });
    await flush();
    backend.expectOne('/api/branch/requests').flush({ items: [] });
    expect(body).toEqual({ items: [] });
  });

  it('ends the session when the refresh fails and goes to the sign-in', async () => {
    sessionStorage.setItem('asanzeman.bank.session', JSON.stringify({ accessToken: bankToken(), refreshToken: 'r1' }));
    const { http, backend, router, store } = setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    let failed = false;
    http.get('/api/branch/requests').subscribe({ error: () => (failed = true) });
    backend.expectOne('/api/branch/requests').flush({}, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/auth/refresh').flush({}, { status: 401, statusText: 'Unauthorized' });
    await flush();
    expect(failed).toBe(true);
    expect(store.accessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('refreshes an expired token before answering who is signed in', async () => {
    sessionStorage.setItem('asanzeman.bank.session', JSON.stringify({ accessToken: bankToken('ADMIN', -60), refreshToken: 'r1' }));
    const { store, backend } = setup();
    const current = store.current();
    backend.expectOne('/api/auth/refresh').flush({ accessToken: bankToken('ADMIN'), refreshToken: 'r2' });
    expect((await current)?.role).toBe('admin');
  });

  it('has nobody without a session, and drops a stored token of another role', async () => {
    const { store } = setup();
    expect(await store.current()).toBeNull();
    sessionStorage.setItem('asanzeman.bank.session', JSON.stringify({ accessToken: bankToken('CUSTOMER'), refreshToken: null }));
    TestBed.resetTestingModule();
    const again = setup();
    expect(await again.store.current()).toBeNull();
    expect(sessionStorage.getItem('asanzeman.bank.session')).toBeNull();
  });

  it('signs out on the server and goes to the sign-in, even if the server cannot be reached', async () => {
    sessionStorage.setItem('asanzeman.bank.session', JSON.stringify({ accessToken: bankToken(), refreshToken: 'r1' }));
    const { store, backend, router } = setup();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const logout = store.logout();
    backend.expectOne('/api/auth/logout').flush({}, { status: 503, statusText: 'Unavailable' });
    await logout;
    expect(store.accessToken()).toBeNull();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('sends no token to the sign-in, the refresh or another host', () => {
    expect(isProtectedUrl('/api/auth/bank/login', '/api')).toBe(false);
    expect(isProtectedUrl('/api/auth/refresh', '/api')).toBe(false);
    expect(isProtectedUrl('https://elsewhere/api/x', '/api')).toBe(false);
    expect(isProtectedUrl('/api/branch/requests', '/api')).toBe(true);
  });
});
