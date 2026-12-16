import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  OnInit,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  ARCAPTCHA_CONFIG,
  ARCAPTCHA_TEST_SITE_KEY,
  ArcaptchaApi,
  ArcaptchaPanel,
  ArcaptchaProvider,
  ArcaptchaScript,
} from './arcaptcha';

/** The token the widget hands to its callback: a string, or `{ arcaptcha_token }` as `execute()` resolves. */
export function widgetToken(answer: unknown): string | null {
  if (typeof answer === 'string') return answer || null;
  const token = (answer as { arcaptcha_token?: unknown } | null)?.arcaptcha_token;
  return typeof token === 'string' && token ? token : null;
}

/**
 * The ARcaptcha checkbox «من ربات نیستم» on a login page (ARcaptcha document 4.0.0, explicit rendering). It renders with
 * the panel's site key and passes the token to {@link ArcaptchaProvider}. With the test site key it renders nothing
 * but a note, and the provider sends the test token.
 */
@Component({
  selector: 'app-arcaptcha',
  standalone: true,
  template: `
    @if (testKey) {
      <p class="arcaptcha-note" role="note">کپچای آزمایشی فعال است؛ فقط برای محیط آزمون.</p>
    } @else {
      <div #box class="arcaptcha-box"></div>
      @if (failed()) {
        <p class="sbui-login__error" role="alert">{{ failed() }}</p>
      }
    }
  `,
  styles: `
    :host { display: block; }
    .arcaptcha-box { min-height: 4rem; }
    .arcaptcha-note { margin: 0; font-size: var(--sbui-font-size-sm, 0.875rem); color: var(--sbui-color-text-muted, #6b7280); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArcaptchaWidget implements OnInit {
  readonly panel = input.required<ArcaptchaPanel>();

  private readonly config = inject(ARCAPTCHA_CONFIG);
  private readonly script = inject(ArcaptchaScript);
  private readonly captcha = inject(ArcaptchaProvider);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');

  readonly failed = signal('');
  testKey = false;

  ngOnInit(): void {
    const siteKey = this.config.siteKeys[this.panel()];
    this.testKey = siteKey === ARCAPTCHA_TEST_SITE_KEY;
    this.destroyRef.onDestroy(() => this.captcha.detach());
    if (this.testKey) {
      this.captcha.attachTestKey();
      return;
    }
    this.captcha.detach();
    this.script.load().then(
      (api) => this.render(api, siteKey),
      () => this.failed.set('کپچا بارگذاری نشد. اتصال را بررسی کنید و صفحه را دوباره باز کنید.'),
    );
  }

  private render(api: ArcaptchaApi, siteKey: string): void {
    const box = this.box()?.nativeElement;
    if (!box) return;
    const inZone = (action: () => void) => () => this.zone.run(action);
    const widgetId = api.render(box, {
      site_key: siteKey,
      lang: 'fa',
      callback: (answer: unknown) =>
        this.zone.run(() => {
          const token = widgetToken(answer);
          if (token) {
            this.failed.set('');
            this.captcha.accept(token);
          }
        }),
      expired_callback: inZone(() => this.captcha.expire()),
      chlexpired_callback: inZone(() => this.captcha.expire()),
      reset_callback: inZone(() => this.captcha.expire()),
      error_callback: inZone(() => {
        this.captcha.expire();
        this.failed.set('تأیید کپچا انجام نشد. دوباره تلاش کنید.');
      }),
    });
    this.captcha.attach(() => api.reset(widgetId));
    this.destroyRef.onDestroy(() => api.destroy?.(widgetId));
  }
}
