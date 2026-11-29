import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AutocompleteComponent, DatePickerComponent, FormFieldComponent, InputComponent } from '@sbui/forms';
import { ButtonComponent } from '@sbui/ui';
import { AgencyRegistrationApi, LookupCustomer, RegisteredRequest } from '../../../api/agency-registration.api';
import { normalizeDigits } from '../../../shared/jalali';
import { problemDetail } from '../../../shared/problem';
import {
  CompanionValue,
  MAX_COMPANIONS,
  RegistrationValue,
  amountValidator,
  nationalCodeValidator,
  notAfter,
  notBefore,
  toRegisterBody,
  todayIso,
} from './registration.model';

const messages = {
  required: 'این فیلد الزامی است.',
  nationalCode: 'کد ملی معتبر نیست.',
  amount: 'مبلغ را به ریال و به صورت عدد صحیح (حداکثر ۱۶ رقم) وارد کنید.',
  past: 'تاریخ نباید گذشته باشد.',
  future: 'تاریخ نباید در آینده باشد.',
  maxlength: 'متن طولانی‌تر از حد مجاز است.',
} as const;

type CompanionForm = FormGroup<{
  fullName: FormControl<string>;
  nationalCode: FormControl<string>;
  birthDate: FormControl<string>;
  passportNumber: FormControl<string>;
}>;

/** A Persian message for the first validation error of a control, or '' while it is untouched or valid. */
export function fieldError(control: { touched: boolean; errors: Record<string, unknown> | null }): string {
  if (!control.touched || !control.errors) return '';
  const key = Object.keys(control.errors).find((name) => name in messages) as keyof typeof messages | undefined;
  return key ? messages[key] : '';
}

/** Registration of an issuance request (SRS UC-AZS-8, D52): look the customer up, then fill the request and send it. */
@Component({
  selector: 'app-register-request-page',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, FormFieldComponent, InputComponent, AutocompleteComponent, DatePickerComponent, ButtonComponent],
  templateUrl: './register-request.page.html',
  styles: [
    '.register { display: grid; gap: 1rem; max-width: 52rem; margin-inline: auto; padding: 1rem; }',
    '.register__row { display: grid; gap: 0.75rem; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); align-items: start; }',
    '.register__card { border: 1px solid var(--sbui-border-default, #d0d5dd); border-radius: 0.5rem; padding: 0.75rem 1rem; }',
    '.register__problem { color: var(--sbui-text-danger); }',
    '.register__actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterRequestPage {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly api = inject(AgencyRegistrationApi);
  private readonly router = inject(Router);

  readonly today = todayIso();
  readonly maxCompanions = MAX_COMPANIONS;
  readonly fieldError = fieldError;

  readonly companions = this.fb.array<CompanionForm>([]);
  readonly form = this.fb.group({
    nationalCode: ['', [Validators.required, nationalCodeValidator]],
    branchCode: ['', [Validators.required]],
    amount: ['', [Validators.required, amountValidator]],
    dueDate: ['', [Validators.required, notBefore(() => this.today)]],
    companions: this.companions as FormArray<CompanionForm>,
  });

  readonly customer = signal<LookupCustomer | null>(null);
  readonly lookingUp = signal(false);
  readonly lookupProblem = signal('');
  readonly submitting = signal(false);
  readonly submitProblem = signal('');
  readonly registered = signal<RegisteredRequest | null>(null);
  readonly companionCount = signal(0);

  readonly branchSearch = (query: string) => this.api.branches(query);

  constructor() {
    // A customer found for one national code says nothing about another.
    this.form.controls.nationalCode.valueChanges.subscribe((value) => {
      const found = this.customer();
      if (found && normalizeDigits(value.trim()) !== found.nationalCode) this.customer.set(null);
    });
  }

  addCompanion(): void {
    if (this.companions.length >= MAX_COMPANIONS) return;
    this.companions.push(
      this.fb.group({
        fullName: ['', [Validators.required, Validators.maxLength(100)]],
        nationalCode: ['', [Validators.required, nationalCodeValidator]],
        birthDate: ['', [Validators.required, notAfter(() => this.today)]],
        passportNumber: ['', [Validators.required, Validators.maxLength(30)]],
      }),
    );
    this.companionCount.set(this.companions.length);
  }

  removeCompanion(index: number): void {
    this.companions.removeAt(index);
    this.companionCount.set(this.companions.length);
  }

  lookup(): void {
    const control = this.form.controls.nationalCode;
    control.markAsTouched();
    if (control.invalid || this.lookingUp()) return;
    this.lookupProblem.set('');
    this.lookingUp.set(true);
    this.api.lookupCustomer(normalizeDigits(control.value.trim())).subscribe({
      next: (customer) => {
        this.customer.set({ ...customer, nationalCode: normalizeDigits(control.value.trim()) });
        this.lookingUp.set(false);
      },
      error: (error: unknown) => {
        this.customer.set(null);
        this.lookupProblem.set(problemDetail(error) ?? 'جستجوی مشتری ممکن نشد. بعداً دوباره تلاش کنید.');
        this.lookingUp.set(false);
      },
    });
  }

  submit(): void {
    if (this.submitting()) return;
    this.submitProblem.set('');
    this.form.markAllAsTouched();
    if (!this.customer()) {
      this.submitProblem.set('ابتدا مشتری را با کد ملی جستجو کنید.');
      return;
    }
    if (this.form.invalid) return;
    const value = this.form.getRawValue() as RegistrationValue & { companions: CompanionValue[] };
    this.submitting.set(true);
    this.api.register(toRegisterBody(value)).subscribe({
      next: (result) => {
        this.registered.set(result);
        this.submitting.set(false);
      },
      error: (error: unknown) => {
        this.submitProblem.set(problemDetail(error) ?? 'ثبت درخواست ممکن نشد. بعداً دوباره تلاش کنید.');
        this.submitting.set(false);
      },
    });
  }

  /** Back to an empty form after a successful registration. */
  another(): void {
    this.companions.clear();
    this.companionCount.set(0);
    this.form.reset();
    this.customer.set(null);
    this.registered.set(null);
    this.submitProblem.set('');
    this.lookupProblem.set('');
  }

  backToList(): Promise<boolean> {
    return this.router.navigateByUrl('/requests');
  }
}
