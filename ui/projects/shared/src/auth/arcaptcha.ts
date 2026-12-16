import { DOCUMENT, Injectable, InjectionToken, inject, signal } from '@angular/core';

/** The three login panels; each has its own ARcaptcha site key (D37). */
export type ArcaptchaPanel = 'bank' | 'agency' | 'customer';

/** ARcaptcha's test key set (ARcaptcha document 4.0.0, "Integration Testing: Test Keys"). No protection against bots. */
export const ARCAPTCHA_TEST_SITE_KEY = '0000000000';
export const ARCAPTCHA_TEST_TOKEN = '0'.repeat(30);

export interface ArcaptchaConfig {
  /** The widget script, served by the bank's ARcaptcha. */
  scriptUrl: string;
  /** Public site keys, one per panel. */
  siteKeys: Record<ArcaptchaPanel, string>;
}

/**
 * Where the widget comes from and the site keys. Site keys are public. These are the test keys: replace them with the
 * bank's keys (or provide ARCAPTCHA_CONFIG in the app config) before a real deployment.
 */
export const ARCAPTCHA_CONFIG = new InjectionToken<ArcaptchaConfig>('ARCAPTCHA_CONFIG', {
  providedIn: 'root',
  factory: () => ({
    scriptUrl: 'https://challenge.sb24.ir/widget/1/api.js',
    siteKeys: { bank: ARCAPTCHA_TEST_SITE_KEY, agency: ARCAPTCHA_TEST_SITE_KEY, customer: ARCAPTCHA_TEST_SITE_KEY },
  }),
});

/** Thrown by {@link ArcaptchaProvider.token} when the user has not ticked the CAPTCHA yet. */
export class CaptchaMissingError extends Error {
  constructor() {
    super('ARcaptcha has not been solved');
    this.name = 'CaptchaMissingError';
  }
}

/** The part of the widget's global API we use (ARcaptcha document 4.0.0, "JavaScript API"). */
export interface ArcaptchaApi {
  render(container: HTMLElement, params: Record<string, unknown>): string;
  reset(widgetId?: string): void;
  destroy?(widgetId?: string): void;
}

/** Loads the widget script once and resolves with `window.arcaptcha` when it is ready. */
@Injectable({ providedIn: 'root' })
export class ArcaptchaScript {
  private readonly document = inject(DOCUMENT);
  private readonly config = inject(ARCAPTCHA_CONFIG);
  private loading?: Promise<ArcaptchaApi>;

  load(): Promise<ArcaptchaApi> {
    this.loading ??= new Promise<ArcaptchaApi>((resolve, reject) => {
      const window = this.document.defaultView as (Window & { arcaptcha?: ArcaptchaApi }) | null;
      const ready = () => typeof window?.arcaptcha?.render === 'function';
      if (ready()) return resolve(window!.arcaptcha!);
      const script = this.document.createElement('script');
      script.src = this.config.scriptUrl;
      script.async = true;
      script.onerror = () => {
        this.loading = undefined;
        reject(new Error('ARcaptcha script did not load'));
      };
      script.onload = () => {
        // the script sets window.arcaptcha a moment after it loads
        let tries = 0;
        const wait = () => {
          if (ready()) resolve(window!.arcaptcha!);
          else if (++tries > 50) {
            this.loading = undefined;
            reject(new Error('ARcaptcha did not start'));
          } else setTimeout(wait, 100);
        };
        wait();
      };
      this.document.head.appendChild(script);
    });
    return this.loading;
  }
}

/**
 * Holds the one-time ARcaptcha token the backend verifies before every login (D37, fail closed). The widget on the
 * login page puts the token here; the session stores take it with {@link token}. A token is used once, so taking it
 * resets the widget and the user ticks it again for the next attempt.
 */
@Injectable({ providedIn: 'root' })
export class ArcaptchaProvider {
  private readonly current = signal<string | null>(null);
  private resetWidget: (() => void) | null = null;
  private testMode = false;

  /** True once there is a token to send. */
  readonly solved = this.current.asReadonly();

  /** The token for one login attempt; rejects with {@link CaptchaMissingError} when the CAPTCHA is not solved. */
  token(): Promise<string> {
    const token = this.current();
    if (!token) return Promise.reject(new CaptchaMissingError());
    if (!this.testMode) {
      this.current.set(null);
      this.resetWidget?.();
    }
    return Promise.resolve(token);
  }

  /** The widget was solved. */
  accept(token: string): void {
    this.current.set(token);
  }

  /** The token expired or the widget was reset. */
  expire(): void {
    this.current.set(null);
  }

  /** A widget is on the page; `reset` clears it after its token is used. */
  attach(reset: () => void): void {
    this.testMode = false;
    this.resetWidget = reset;
    this.current.set(null);
  }

  /** The test site key: no widget, the documented test token, which the backend verifies with the test secret. */
  attachTestKey(): void {
    this.testMode = true;
    this.resetWidget = null;
    this.current.set(ARCAPTCHA_TEST_TOKEN);
  }

  /** The login page was left. */
  detach(): void {
    this.testMode = false;
    this.resetWidget = null;
    this.current.set(null);
  }
}
