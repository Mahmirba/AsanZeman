import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AUTHORIZATION_HANDLER } from '@sbui/platform/authz';
import { ArcaptchaProvider } from '@asanzeman/shared/auth/arcaptcha';
import { CurrentUserStore, authInterceptor, isProtectedUrl, panelOfUrl } from './current-user.store';
import { agencyToken, customerToken } from './testing';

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
  return {
    store: TestBed.inject(CurrentUserStore),
    http: TestBed.inject(HttpClient),
    backend: TestBed.inject(HttpTestingController),
    router: TestBed.inject(Router),
  };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve));

describe('customer sign-in', () => {
  it('sends the code in step 1 and opens a one-token session in step 2', async () => {
    const { store, backend } = setup();
    const started = store.startCustomerLogin({ username: '1000000011', password: 'pw' });
    await flush();
    const first = backend.expectOne('/api/auth/customer/login');
    expect(first.request.body).toEqual({ username: '1000000011', password: 'pw', arcaptchaToken: 'captcha-1' });
    first.flush({ challengeId: 'c-1', expiresInSeconds: 120 });
    expect(await started).toEqual({ challengeId: 'c-1', expiresInSeconds: 120 });
    expect(store.authenticated()).toBe(false);

    const verified = store.verifyCustomerCode('c-1', '1234');
    const second = backend.expectOne('/api/auth/customer/otp/verify');
    expect(second.request.body).toEqual({ challengeId: 'c-1', code: '1234' });
    second.flush({ accessToken: customerToken(), expiresIn: 1800, refreshExpiresIn: 0 });
    await verified;
    expect(store.authenticated()).toBe(true);
    expect(store.panel()).toBe('customer');
    expect(store.currentUser()?.roles).toEqual(['customer']);
    expect(store.currentUser()?.displayName).toBe('1000000011');
    expect(store.homePath()).toBe('/customer/requests');
    expect(store.loginPath()).toBe('/customer/login');
    backend.verify();
  });

  it('rejects an agency token on the customer route and keeps no session', async () => {
    const { store, backend } = setup();
    const verified = store.verifyCustomerCode('c-1', '1234');
    backend.expectOne('/api/auth/customer/otp/verify').flush({ accessToken: agencyToken(), expiresIn: 900, refreshExpiresIn: 0 });
    await expect(verified).rejects.toThrow('login.wrong-role');
    expect(store.authenticated()).toBe(false);
    expect(sessionStorage.length).toBe(0);
    backend.verify();
  });

  it('leaves a wrong code as an error for the page to show', async () => {
    const { store, backend } = setup();
    const verified = store.verifyCustomerCode('c-1', '0000');
    backend.expectOne('/api/auth/customer/otp/verify').flush({ detail: 'x' }, { status: 400, statusText: 'Bad Request' });
    await expect(verified).rejects.toBeTruthy();
    expect(store.authenticated()).toBe(false);
    backend.verify();
  });

  it('sends the customer to the customer sign-in when the session ends (no refresh token)', async () => {
    sessionStorage.setItem('asanzeman.session', JSON.stringify({ accessToken: customerToken(), refreshToken: null }));
    const { http, backend, store, router } = setup();
    await store.getUserInfo();
    const navigate = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    const failure = new Promise((resolve) => http.get('/api/customer/requests').subscribe({ error: resolve }));
    backend.expectOne('/api/customer/requests').flush({}, { status: 401, statusText: 'Unauthorized' });
    await failure;
    expect(navigate).toHaveBeenCalledWith('/customer/login');
    expect(store.accessToken()).toBeNull();
    backend.verify();
  });

  it('keeps an agency on the agency sign-in paths', async () => {
    sessionStorage.setItem('asanzeman.session', JSON.stringify({ accessToken: agencyToken(), refreshToken: 'r' }));
    const { store } = setup();
    await store.getUserInfo();
    expect(store.panel()).toBe('agency');
    expect(store.loginPath()).toBe('/login');
    expect(store.homePath()).toBe('/requests');
  });

  it('does not attach the token to the customer sign-in calls', () => {
    expect(isProtectedUrl('/api/auth/customer/login', '/api')).toBe(false);
    expect(isProtectedUrl('/api/auth/customer/otp/verify', '/api')).toBe(false);
    expect(isProtectedUrl('/api/customer/requests', '/api')).toBe(true);
  });

  it('tells the customer panel from the agency panel by URL', () => {
    expect(panelOfUrl('/customer/requests')).toBe('customer');
    expect(panelOfUrl('/customer')).toBe('customer');
    expect(panelOfUrl('/customer/login?returnUrl=%2Fx')).toBe('customer');
    expect(panelOfUrl('/requests')).toBe('agency');
    expect(panelOfUrl('/customers')).toBe('agency');
  });
});
