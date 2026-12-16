import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ARCAPTCHA_CONFIG,
  ARCAPTCHA_TEST_SITE_KEY,
  ARCAPTCHA_TEST_TOKEN,
  ArcaptchaProvider,
  ArcaptchaScript,
  CaptchaMissingError,
} from './arcaptcha';

describe('ArcaptchaProvider', () => {
  let captcha: ArcaptchaProvider;
  beforeEach(() => (captcha = TestBed.inject(ArcaptchaProvider)));

  it('refuses a login before the CAPTCHA is solved', async () => {
    await expect(captcha.token()).rejects.toBeInstanceOf(CaptchaMissingError);
  });

  it('gives the token once and resets the widget, since ARcaptcha tokens are single-use', async () => {
    const reset = vi.fn();
    captcha.attach(reset);
    captcha.accept('tok-1');
    expect(captcha.solved()).toBe('tok-1');
    await expect(captcha.token()).resolves.toBe('tok-1');
    expect(reset).toHaveBeenCalledOnce();
    await expect(captcha.token()).rejects.toBeInstanceOf(CaptchaMissingError);
  });

  it('forgets an expired token', async () => {
    captcha.attach(() => undefined);
    captcha.accept('tok-1');
    captcha.expire();
    await expect(captcha.token()).rejects.toBeInstanceOf(CaptchaMissingError);
  });

  it('sends the documented test token every time with the test site key', async () => {
    captcha.attachTestKey();
    await expect(captcha.token()).resolves.toBe(ARCAPTCHA_TEST_TOKEN);
    await expect(captcha.token()).resolves.toBe(ARCAPTCHA_TEST_TOKEN);
    expect(ARCAPTCHA_TEST_TOKEN).toBe('000000000000000000000000000000');
  });

  it('drops the token and the widget when the login page is left', async () => {
    const reset = vi.fn();
    captcha.attach(reset);
    captcha.accept('tok-1');
    captcha.detach();
    await expect(captcha.token()).rejects.toBeInstanceOf(CaptchaMissingError);
    expect(reset).not.toHaveBeenCalled();
  });
});

describe('ARCAPTCHA_CONFIG', () => {
  it("uses the bank's widget script and the test site key for every panel", () => {
    const config = TestBed.inject(ARCAPTCHA_CONFIG);
    expect(config.scriptUrl).toBe('https://challenge.sb24.ir/widget/1/api.js');
    expect(config.siteKeys).toEqual({ bank: ARCAPTCHA_TEST_SITE_KEY, agency: ARCAPTCHA_TEST_SITE_KEY, customer: ARCAPTCHA_TEST_SITE_KEY });
  });
});

describe('ArcaptchaScript', () => {
  const api = { render: () => 'w1', reset: () => undefined };
  let document: Document;
  beforeEach(() => {
    document = TestBed.inject(DOCUMENT);
    document.head.querySelectorAll('script[data-test-arcaptcha]').forEach((s) => s.remove());
  });
  afterEach(() => delete (document.defaultView as unknown as { arcaptcha?: unknown }).arcaptcha);

  function lastScript(): HTMLScriptElement {
    const scripts = document.head.querySelectorAll('script');
    return scripts[scripts.length - 1];
  }

  it('uses window.arcaptcha when the script is already there', async () => {
    (document.defaultView as unknown as { arcaptcha: unknown }).arcaptcha = api;
    await expect(TestBed.inject(ArcaptchaScript).load()).resolves.toBe(api);
  });

  it('adds the script once and resolves when the API is ready', async () => {
    const script = TestBed.inject(ArcaptchaScript);
    const first = script.load();
    const second = script.load();
    expect(first).toBe(second);
    const tag = lastScript();
    expect(tag.src).toBe('https://challenge.sb24.ir/widget/1/api.js');
    expect(tag.async).toBe(true);
    (document.defaultView as unknown as { arcaptcha: unknown }).arcaptcha = api;
    tag.onload?.(new Event('load'));
    await expect(first).resolves.toBe(api);
  });

  it('rejects when the script does not load, and tries again next time', async () => {
    const script = TestBed.inject(ArcaptchaScript);
    const first = script.load();
    lastScript().onerror?.(new Event('error'));
    await expect(first).rejects.toThrow('did not load');
    expect(script.load()).not.toBe(first);
  });

  it('rejects when the script loads but never starts', async () => {
    vi.useFakeTimers();
    try {
      const script = TestBed.inject(ArcaptchaScript);
      const loading = script.load();
      const failed = expect(loading).rejects.toThrow('did not start');
      lastScript().onload?.(new Event('load'));
      await vi.advanceTimersByTimeAsync(6000);
      await failed;
    } finally {
      vi.useRealTimers();
    }
  });
});
