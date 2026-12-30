import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AutocompleteComponent, DatePickerComponent, FormFieldComponent, InputComponent } from '@sbui/forms';
import { BadgeComponent, ButtonComponent, IconComponent, ModalComponent } from '@sbui/ui';
import { map } from 'rxjs';
import { AgencyRegistrationApi, LookupCustomer, RegisterBody, RegisteredRequest } from '../../../api/agency-registration.api';
import { formatRials } from '@asanzeman/shared/amount';
import { normalizeDigits } from '@asanzeman/shared/jalali';
import { ThousandsDirective } from '@asanzeman/shared/thousands.directive';
import { problemDetail } from '@asanzeman/shared/problem';
import {
  CompanionValue,
  MAX_COMPANIONS,
  RegistrationValue,
  PickedDayValue,
  amountValidator,
  dayRequired,
  nationalCodeValidator,
  notAfter,
  notBefore,
  toRegisterBody,
  todayIso,
} from './registration.model';

const messages = {
  required: 'این فیلد الزامی است.',
  nationalCode: 'کد ملی معتبر نیست.',
  amount: 'مبلغ را به ریال و به صورت عدد صحیح و حداکثر ۹٬۰۰۷٬۱۹۹٬۲۵۴٬۷۴۰٬۹۹۱ وارد کنید.',
  past: 'تاریخ نباید گذشته باشد.',
  future: 'تاریخ نباید در آینده باشد.',
  maxlength: 'متن طولانی‌تر از حد مجاز است.',
} as const;

type CompanionForm = FormGroup<{
  fullName: FormControl<string>;
  nationalCode: FormControl<string>;
  birthDate: FormControl<PickedDayValue>;
  passportNumber: FormControl<string>;
}>;

/** A Persian message for the first validation error of a control, or '' while it is untouched or valid. */
export function fieldError(control: { touched: boolean; errors: Record<string, unknown> | null }): string {
  if (!control.touched || !control.errors) return '';
  const key = Object.keys(control.errors).find((name) => name in messages) as keyof typeof messages | undefined;
  return key ? messages[key] : '';
}

/** What «ادامه» shows before «ثبت نهایی» (SRS UC-AZS-8, step 10). */
export interface RegistrationPreview {
  readonly customer: LookupCustomer;
  readonly body: RegisterBody;
  readonly amount: string;
  readonly branch: string;
}

/**
 * Registration of an issuance request (SRS UC-AZS-8, D52) in a dialog: look the customer up («جستجو»), fill the
 * request, «ادامه» to a preview, then «ثبت نهایی». Until then everything can still be edited. `registered` fires as soon as the server accepts it, so the list behind the
 * dialog can refresh; `closed` fires when the user leaves the dialog.
 */
@Component({
  selector: 'app-register-request-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, FormFieldComponent, InputComponent, AutocompleteComponent, DatePickerComponent, ButtonComponent, BadgeComponent, IconComponent, ModalComponent, ThousandsDirective],
  templateUrl: './register-request.dialog.html',
  styles: [
    '.companion { display: grid; gap: var(--sbui-space-4); padding: var(--sbui-space-4); border: 1px solid var(--sbui-color-gray-200); border-radius: var(--sbui-radius-lg); margin: 0; }',
    '.customer-card { display: grid; gap: var(--sbui-space-1); padding: var(--sbui-space-4); border: 1px solid var(--sbui-color-gray-200); border-radius: var(--sbui-radius-lg); }',
    '.lookup-row { display: grid; gap: var(--sbui-space-4); grid-template-columns: minmax(0, 1fr) auto; align-items: end; }',
    '.section-title { margin: 0; font-size: var(--sbui-font-size-md); }',
    '.companion .field-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterRequestDialog {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly api = inject(AgencyRegistrationApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef, { optional: true });

  readonly open = input(false);
  readonly closed = output<void>();
  readonly registered = output<void>();

  readonly today = todayIso();
  readonly maxCompanions = MAX_COMPANIONS;
  readonly fieldError = fieldError;

  readonly companions = this.fb.array<CompanionForm>([]);
  readonly form = this.fb.group({
    nationalCode: ['', [Validators.required, nationalCodeValidator]],
    branchCode: ['', [Validators.required]],
    amount: ['', [Validators.required, amountValidator]],
    dueDate: this.fb.control<PickedDayValue>('', [dayRequired, notBefore(() => this.today)]),
    companions: this.companions as FormArray<CompanionForm>,
  });

  readonly customer = signal<LookupCustomer | null>(null);
  readonly lookingUp = signal(false);
  readonly lookupProblem = signal('');
  readonly submitting = signal(false);
  readonly submitProblem = signal('');
  readonly result = signal<RegisteredRequest | null>(null);
  readonly companionCount = signal(0);
  /** The preview after «ادامه»; null while the form is being filled. */
  readonly preview = signal<RegistrationPreview | null>(null);
  /** The labels of the branches the list has offered, for the preview. */
  private readonly branchLabels = new Map<string, string>();

  readonly branchSearch = (query: string) =>
    this.api.branches(query).pipe(
      map((options) => {
        for (const option of options) this.branchLabels.set(option.value, option.label);
        return options;
      }),
    );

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
        birthDate: this.fb.control<PickedDayValue>('', [dayRequired, notAfter(() => this.today)]),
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
    // The field stays editable while the lookup runs: an answer for a code that is no longer in the field is dropped,
    // so the customer shown (and later previewed) is always the one for the code that will be registered.
    const searched = normalizeDigits(control.value.trim());
    const stillSearched = () => normalizeDigits(control.value.trim()) === searched;
    this.api.lookupCustomer(searched).subscribe({
      next: (customer) => {
        if (stillSearched()) this.customer.set({ ...customer, nationalCode: searched });
        this.lookingUp.set(false);
      },
      error: (error: unknown) => {
        this.customer.set(null);
        if (stillSearched()) this.lookupProblem.set(problemDetail(error) ?? 'جستجوی مشتری ممکن نشد. بعداً دوباره تلاش کنید.');
        this.lookingUp.set(false);
      },
    });
  }

  /** «ادامه»: check the form and show what will be registered. */
  next(): void {
    this.submitProblem.set('');
    this.form.markAllAsTouched();
    const customer = this.customer();
    if (!customer) {
      this.submitProblem.set('ابتدا مشتری را با کد ملی جستجو کنید.');
      return;
    }
    if (this.form.invalid) return;
    const body = toRegisterBody(this.form.getRawValue() as RegistrationValue & { companions: CompanionValue[] });
    this.preview.set({
      customer,
      body,
      amount: formatRials(body.amount),
      branch: this.branchLabels.get(body.branchCode) ?? body.branchCode,
    });
  }

  /** Back from the preview to the form, which keeps what was entered. */
  edit(): void {
    if (!this.submitting()) this.preview.set(null);
  }

  /** «ثبت نهایی»: send the previewed request. */
  submit(): void {
    const preview = this.preview();
    if (this.submitting() || !preview) return;
    this.submitProblem.set('');
    this.submitting.set(true);
    this.api.register(preview.body).subscribe({
      next: (result) => {
        this.result.set(result);
        this.preview.set(null);
        this.submitting.set(false);
        this.registered.emit();
      },
      error: (error: unknown) => {
        this.submitProblem.set(problemDetail(error) ?? 'ثبت درخواست ممکن نشد. بعداً دوباره تلاش کنید.');
        this.submitting.set(false);
      },
    });
  }

  /** A date picker was opened (click, Enter or Space): once its calendar is open, scroll the dialog so the whole calendar is visible. */
  revealCalendar(): void {
    setTimeout(() => this.host?.nativeElement.querySelector('.calendar')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }));
  }

  /** Back to an empty form (after a registration, or when the dialog is left). */
  reset(): void {
    this.companions.clear();
    this.companionCount.set(0);
    this.form.reset();
    this.customer.set(null);
    this.result.set(null);
    this.preview.set(null);
    this.submitProblem.set('');
    this.lookupProblem.set('');
  }

  /** Leave the dialog. A finished registration starts the next one from an empty form; a draft is kept. */
  close(): void {
    if (this.submitting()) return;
    if (this.result()) this.reset();
    this.closed.emit();
  }
}
