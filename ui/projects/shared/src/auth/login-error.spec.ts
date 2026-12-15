import { HttpErrorResponse } from '@angular/common/http';
import { CaptchaMissingError } from './arcaptcha';
import { loginErrorMessage } from './login-error';

describe('loginErrorMessage', () => {
  it('shows the Persian detail of a problem response', () => {
    const error = new HttpErrorResponse({ status: 401, error: { detail: 'نام کاربری یا گذرواژه نادرست است.' } });
    expect(loginErrorMessage(error)).toBe('نام کاربری یا گذرواژه نادرست است.');
  });

  it('says the system is unavailable for a network failure or a 5xx', () => {
    expect(loginErrorMessage(new HttpErrorResponse({ status: 0 }))).toContain('در دسترس نیست');
    expect(loginErrorMessage(new HttpErrorResponse({ status: 503, error: { detail: 'x' } }))).toContain('در دسترس نیست');
  });

  it('uses the generic message when there is no usable detail', () => {
    expect(loginErrorMessage(new HttpErrorResponse({ status: 400, error: {} }))).toContain('ورود ناموفق بود');
    expect(loginErrorMessage(new HttpErrorResponse({ status: 400, error: { detail: '  ' } }))).toContain('ورود ناموفق بود');
  });

  it('asks for the CAPTCHA when it was not solved', () => {
    expect(loginErrorMessage(new CaptchaMissingError())).toBe('گزینهٔ «من ربات نیستم» را تأیید کنید.');
  });

  it('uses the generic message for anything that is not an HTTP error', () => {
    expect(loginErrorMessage(new Error('login.wrong-role'))).toContain('ورود ناموفق بود');
  });
});
