import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CheckboxComponent, FormFieldComponent, InputComponent } from '@sbui/forms';
import { ButtonComponent, IconComponent } from '@sbui/ui';
import { CUSTOMER_HOME_PATH, CurrentUserStore, OtpChallenge, safeReturnUrl } from '../authentication/current-user.store';
import { loginErrorMessage } from '@asanzeman/shared/auth/login-error';
import { normalizeDigits } from '@asanzeman/shared/jalali';

export const OTP_LENGTH = 4;

/** The code is exactly four digits, in any digit script (D34). Empty is left to `required`. */
export function otpDigits(text: string): string {
  return normalizeDigits(text).replace(/\s/gu, '');
}

/** mm:ss for the countdown, with Persian digits. */
export function countdownText(seconds: number): string {
  const left = Math.max(0, Math.floor(seconds));
  const two = new Intl.NumberFormat('fa-IR', { useGrouping: false, minimumIntegerDigits: 2 });
  return `${two.format(Math.floor(left / 60))}:${two.format(left % 60)}`;
}

/**
 * The customer's sign-in (SRS 6.3, D53): step 1 is the user name and password, which sends a code to the mobile the
 * bank holds; step 2 is the code. The session is one 30-minute token with no refresh token (D7).
 */
@Component({
  selector: 'app-customer-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, InputComponent, FormFieldComponent, CheckboxComponent, ButtonComponent, IconComponent],
  templateUrl: './customer-login.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerLoginPage {
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly auth = inject(CurrentUserStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly systemName = 'آسان ضمان';
  readonly passwordVisible = signal(false);
  readonly submitting = signal(false);
  readonly errorMessage = signal('');
  /** Set once the code was sent: the page then asks for it. */
  readonly challenge = signal<OtpChallenge | null>(null);
  readonly secondsLeft = signal(0);
  readonly expired = computed(() => this.challenge() !== null && this.secondsLeft() <= 0);
  readonly remaining = computed(() => countdownText(this.secondsLeft()));

  readonly form = this.formBuilder.group({
    username: ['', [Validators.required, Validators.pattern(/\S/u)]],
    password: ['', [Validators.required]],
  });
  readonly codeForm = this.formBuilder.group({
    code: ['', [Validators.required, Validators.pattern(new RegExp(`^[0-9۰-۹٠-٩]{${OTP_LENGTH}}$`, 'u'))]],
  });

  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    this.destroyRef.onDestroy(() => this.stopTimer());
  }

  usernameError(): string {
    const control = this.form.controls.username;
    return control.touched && control.invalid ? 'نام کاربری را وارد کنید.' : '';
  }

  passwordError(): string {
    const control = this.form.controls.password;
    return control.touched && control.invalid ? 'گذرواژه را وارد کنید.' : '';
  }

  codeError(): string {
    const control = this.codeForm.controls.code;
    return control.touched && control.invalid ? `کد ${new Intl.NumberFormat('fa-IR').format(OTP_LENGTH)} رقمی را وارد کنید.` : '';
  }

  /** Step 1: check the password; the backend sends the code. */
  async submit(): Promise<void> {
    if (this.submitting()) return;
    this.errorMessage.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    try {
      const challenge = await this.auth.startCustomerLogin(this.form.getRawValue());
      this.codeForm.reset();
      this.challenge.set(challenge);
      this.startTimer(challenge.expiresInSeconds);
    } catch (error) {
      this.errorMessage.set(loginErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }

  /** Step 2: the code the customer received. */
  async verify(): Promise<void> {
    const challenge = this.challenge();
    if (this.submitting() || !challenge) return;
    this.errorMessage.set('');
    if (this.codeForm.invalid) {
      this.codeForm.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    try {
      await this.auth.verifyCustomerCode(challenge.challengeId, otpDigits(this.codeForm.controls.code.value));
      this.stopTimer();
      await this.router.navigateByUrl(safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'), CUSTOMER_HOME_PATH));
    } catch (error) {
      this.errorMessage.set(loginErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }

  /** Back to step 1 (a new code needs a new sign-in: the password is not kept). */
  restart(): void {
    this.stopTimer();
    this.challenge.set(null);
    this.secondsLeft.set(0);
    this.errorMessage.set('');
    this.form.controls.password.reset();
    this.passwordVisible.set(false);
  }

  private startTimer(seconds: number): void {
    this.stopTimer();
    const endsAt = Date.now() + seconds * 1000;
    this.secondsLeft.set(seconds);
    this.timer = setInterval(() => {
      const left = Math.ceil((endsAt - Date.now()) / 1000);
      this.secondsLeft.set(Math.max(0, left));
      if (left <= 0) this.stopTimer();
    }, 500);
  }

  private stopTimer(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }
}
