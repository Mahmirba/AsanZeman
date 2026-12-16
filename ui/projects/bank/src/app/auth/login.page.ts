import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { CheckboxComponent, FormFieldComponent, InputComponent } from '@sbui/forms';
import { ButtonComponent, IconComponent } from '@sbui/ui';
import { loginErrorMessage } from '@asanzeman/shared/auth/login-error';
import { ArcaptchaWidget } from '@asanzeman/shared/auth/arcaptcha-widget';
import { safeReturnUrl } from '@asanzeman/shared/auth/return-url';
import { BankSessionStore, HOME_PATH } from './bank-session.store';

/** Bank user sign-in (6.2): the bank user name (with or without @sb24.ir) and password. */
@Component({
  selector: 'app-bank-login-page',
  standalone: true,
  imports: [ReactiveFormsModule, FormsModule, InputComponent, FormFieldComponent, CheckboxComponent, ButtonComponent, IconComponent, ArcaptchaWidget],
  templateUrl: './login.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BankLoginPage {
  private readonly formBuilder = inject(NonNullableFormBuilder);
  private readonly session = inject(BankSessionStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly passwordVisible = signal(false);
  readonly submitting = signal(false);
  readonly errorMessage = signal('');
  readonly form = this.formBuilder.group({
    username: ['', [Validators.required, Validators.pattern(/\S/u)]],
    password: ['', [Validators.required]],
  });

  usernameError(): string {
    const control = this.form.controls.username;
    return control.touched && control.invalid ? 'نام کاربری را وارد کنید.' : '';
  }

  passwordError(): string {
    const control = this.form.controls.password;
    return control.touched && control.invalid ? 'گذرواژه را وارد کنید.' : '';
  }

  async submit(): Promise<void> {
    if (this.submitting()) return;
    this.errorMessage.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    try {
      await this.session.login(this.form.getRawValue());
      await this.router.navigateByUrl(safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'), HOME_PATH));
    } catch (error) {
      this.errorMessage.set(loginErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }
}
