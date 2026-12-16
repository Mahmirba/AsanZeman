import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ARCAPTCHA_CONFIG, ARCAPTCHA_TEST_SITE_KEY, ARCAPTCHA_TEST_TOKEN, ArcaptchaPanel, ArcaptchaProvider, ArcaptchaScript } from './arcaptcha';
import { ArcaptchaWidget, widgetToken } from './arcaptcha-widget';

@Component({
  standalone: true,
  imports: [ArcaptchaWidget],
  template: `@if (shown()) { <app-arcaptcha [panel]="panel" /> }`,
})
class Host {
  panel: ArcaptchaPanel = 'agency';
  readonly shown = signal(true);
}

const flush = () => new Promise((resolve) => setTimeout(resolve));

describe('widgetToken', () => {
  it('reads the token from a string or from { arcaptcha_token }', () => {
    expect(widgetToken('abc')).toBe('abc');
    expect(widgetToken({ arcaptcha_token: 'xyz' })).toBe('xyz');
    expect(widgetToken('')).toBeNull();
    expect(widgetToken({})).toBeNull();
    expect(widgetToken(null)).toBeNull();
  });
});

describe('ArcaptchaWidget', () => {
  function setUp(siteKey: string, load: () => Promise<unknown>) {
    TestBed.configureTestingModule({
      providers: [
        { provide: ARCAPTCHA_CONFIG, useValue: { scriptUrl: 'x', siteKeys: { bank: siteKey, agency: siteKey, customer: siteKey } } },
        { provide: ArcaptchaScript, useValue: { load } },
      ],
    });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    return { fixture, captcha: TestBed.inject(ArcaptchaProvider), html: fixture.nativeElement as HTMLElement };
  }

  it('shows a test note and sends the test token with the test site key, without loading the script', async () => {
    const load = vi.fn();
    const { captcha, html } = setUp(ARCAPTCHA_TEST_SITE_KEY, load);
    expect(load).not.toHaveBeenCalled();
    expect(html.textContent).toContain('کپچای آزمایشی');
    await expect(captcha.token()).resolves.toBe(ARCAPTCHA_TEST_TOKEN);
  });

  it("renders the widget with the panel's site key in Persian and passes the token on", async () => {
    let params: Record<string, (answer?: unknown) => void> = {};
    const api = {
      render: vi.fn((_box: HTMLElement, p: Record<string, (answer?: unknown) => void>) => ((params = p), 'w1')),
      reset: vi.fn(),
      destroy: vi.fn(),
    };
    const { fixture, captcha } = setUp('site-agency', () => Promise.resolve(api));
    await flush();
    expect(api.render).toHaveBeenCalledOnce();
    expect(api.render.mock.calls[0][0]).toBeInstanceOf(HTMLElement);
    expect(params).toMatchObject({ site_key: 'site-agency', lang: 'fa' });

    await expect(captcha.token()).rejects.toThrow();
    params['callback']('tok-1');
    await expect(captcha.token()).resolves.toBe('tok-1');
    expect(api.reset).toHaveBeenCalledWith('w1');

    params['callback']({ arcaptcha_token: 'tok-2' });
    params['expired_callback']();
    await expect(captcha.token()).rejects.toThrow();
    params['callback']('tok-3');
    params['chlexpired_callback']();
    params['callback']('tok-4');
    params['reset_callback']();
    await expect(captcha.token()).rejects.toThrow();

    fixture.componentInstance.shown.set(false);
    fixture.detectChanges();
    expect(api.destroy).toHaveBeenCalledWith('w1');
  });

  it('shows an error when the widget reports one, and clears it once solved', async () => {
    let params: Record<string, (answer?: unknown) => void> = {};
    const api = { render: (_box: HTMLElement, p: Record<string, (answer?: unknown) => void>) => ((params = p), 'w1'), reset: vi.fn() };
    const { fixture, html } = setUp('site-agency', () => Promise.resolve(api));
    await flush();
    params['error_callback']();
    fixture.detectChanges();
    expect(html.textContent).toContain('تأیید کپچا انجام نشد');
    params['callback']('');
    fixture.detectChanges();
    expect(html.textContent).toContain('تأیید کپچا انجام نشد');
    params['callback']('tok-1');
    fixture.detectChanges();
    expect(html.textContent).not.toContain('تأیید کپچا انجام نشد');
  });

  it('says so when the script cannot be loaded, and the login stays refused', async () => {
    const { fixture, captcha, html } = setUp('site-agency', () => Promise.reject(new Error('offline')));
    await flush();
    fixture.detectChanges();
    expect(html.textContent).toContain('کپچا بارگذاری نشد');
    await expect(captcha.token()).rejects.toThrow();
  });
});
