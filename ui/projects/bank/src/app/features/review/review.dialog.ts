import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FormFieldComponent, InputComponent, SelectComponent, TextareaComponent, type SelectOption } from '@sbui/forms';
import { AccordionComponent, PanelDirective } from '@sbui/patterns';
import { AlertComponent, BadgeComponent, ButtonComponent, ConfirmDialogComponent, ErrorStateComponent, LoadingStateComponent, ModalComponent } from '@sbui/ui';
import { Observable } from 'rxjs';
import { formatRials } from '@asanzeman/shared/amount';
import { inquiryTitles, resultTexts, resultVariants, skippedNotes } from '@asanzeman/shared/inquiry';
import { normalizeDigits } from '@asanzeman/shared/jalali';
import { problemDetail } from '@asanzeman/shared/problem';
import { BankSessionStore } from '../../auth/bank-session.store';
import { BranchRequestDetails, BranchRequestsApi, ReviewResult } from '../../api/branch-requests.api';
import { inRevocation, stageLabel } from '../requests.model';
import { ReviewAction, actionLabel, availableActions, guaranteeNumberError, heldByOther, statusVariant } from './review.model';

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';

/** Steps that need text from the user; the others only need a confirmation. */
const formActions: readonly ReviewAction[] = ['reject', 'issue', 'forceRelease'];

const confirmTexts: Partial<Record<ReviewAction, { title: string; description: string }>> = {
  take: { title: 'اقدام روی درخواست', description: 'درخواست به نام شما در حال اقدام قرار می‌گیرد و دیگران فقط آن را می‌بینند. اگر ۶۰ دقیقه کاری روی آن انجام نشود، به صف شعبه برمی‌گردد.' },
  abandon: { title: 'لغو اقدام', description: 'درخواست به صف شعبه برمی‌گردد و دیگر در اختیار شما نیست.' },
  completeRevocation: { title: 'تایید ابطال', description: 'ضمانت‌نامه در فرانگین ابطال شده است؛ درخواست «ابطال شده» ثبت می‌شود.' },
};

const kindLabels: Readonly<Record<string, string>> = { CASH: 'وجه نقد', PLEDGE: 'توثیق سپرده' };

/**
 * One request in a dialog over the inbox (4.1, 4.2): its facts, companions and collateral, and the steps this user may
 * take. The backend decides every step; the dialog shows its Persian message when it refuses (for example 409 when
 * someone else took the request first). `changed` fires after every step, so the inbox can refresh.
 */
@Component({
  selector: 'app-review-dialog',
  standalone: true,
  imports: [AccordionComponent, AlertComponent, BadgeComponent, ButtonComponent, ConfirmDialogComponent, ErrorStateComponent, FormFieldComponent, FormsModule, InputComponent, LoadingStateComponent, ModalComponent, PanelDirective, SelectComponent, TextareaComponent],
  templateUrl: './review.dialog.html',
  styles: ['.inquiry-note { margin-top: var(--sbui-space-1); color: var(--sbui-color-gray-600); font-size: var(--sbui-font-size-sm); }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewDialog {
  private readonly api = inject(BranchRequestsApi);
  private readonly session = inject(BankSessionStore);

  readonly requestId = input<string | null>(null);
  readonly closed = output<void>();
  readonly changed = output<void>();

  readonly open = computed(() => this.requestId() !== null);
  readonly state = signal<LoadState>('loading');
  readonly details = signal<BranchRequestDetails | null>(null);
  readonly pending = signal<ReviewAction | null>(null);
  readonly working = signal(false);
  readonly problem = signal('');
  readonly done = signal('');

  readonly reasonOptions = signal<readonly SelectOption<string>[]>([]);
  readonly reasonId = signal('');
  readonly comment = signal('');
  readonly guaranteeNumber = signal('');
  readonly releaseReason = signal('');
  readonly formError = signal('');
  /** The accordion's open panels: the request's facts first; the user may open several at once. */
  readonly openSteps = signal<readonly string[]>(['facts']);

  readonly row = computed(() => this.details()?.request ?? null);
  readonly request = computed(() => this.row()?.request ?? null);
  readonly companions = computed(() => this.details()?.companions ?? []);
  readonly companionsLabel = computed(() => (this.companions().length ? `همراهان (${this.companions().length.toLocaleString('fa-IR')} نفر)` : 'همراهان'));
  readonly collateral = computed(() =>
    (this.details()?.collateral ?? []).map((item) => ({
      deposit: item.depositNumber ?? '',
      kind: item.kind ? kindLabels[item.kind] : '',
      allocated: formatRials(item.allocated),
      collateral: formatRials(item.collateral),
    })),
  );
  /** «استعلامات اخذ شده» (SRS UC-AZS-14): the latest run's inquiries, named, with their result and when it ended. */
  readonly inquiries = computed(() =>
    (this.details()?.inquiries ?? []).map((item) => ({
      title: item.inquiry ? inquiryTitles[item.inquiry] : '',
      result: item.result ? resultTexts[item.result] : '',
      variant: item.result ? resultVariants[item.result] : ('neutral' as const),
      note: item.result === 'SKIPPED' && item.inquiry ? (skippedNotes[item.inquiry] ?? '') : '',
      takenAt: item.takenAtJalali ?? '',
    })),
  );
  readonly title = computed(() => (this.request()?.trackingCode ? `درخواست ${this.request()?.trackingCode}` : 'جزئیات درخواست'));
  readonly variant = computed(() => statusVariant(this.request()?.status));
  readonly amount = computed(() => formatRials(this.request()?.amount));
  /** «صدور ضمانت‌نامه» or «ابطال ضمانت‌نامه»: the stage the request is in (D73). */
  readonly stage = computed(() => stageLabel(this.request()?.status));
  /** A rejection on a request that did not end rejected is its revocation's (D73). */
  readonly revocationRejection = computed(() => !!this.row()?.rejectionReason && this.request()?.status !== 'REJECTED');
  readonly actions = computed(() => {
    const row = this.row();
    return row ? availableActions(row, this.session.user()) : [];
  });
  readonly readOnlyNote = computed(() => {
    const row = this.row();
    if (!row) return '';
    if (heldByOther(row, this.session.user())) return `این درخواست در اختیار ${row.lockedBy} است و برای شما فقط قابل مشاهده است.`;
    return row.canAct ? '' : 'این درخواست مربوط به شعبهٔ شما نیست و فقط قابل مشاهده است.';
  });
  readonly confirmText = computed(() => {
    const action = this.pending();
    return action && !formActions.includes(action) ? confirmTexts[action] ?? null : null;
  });
  readonly formAction = computed(() => {
    const action = this.pending();
    return action && formActions.includes(action) ? action : null;
  });

  constructor() {
    effect(() => {
      const id = this.requestId();
      untracked(() => {
        this.reset();
        this.done.set('');
        this.details.set(null);
        this.openSteps.set(['facts']);
        if (id !== null) this.load();
      });
    });
  }

  label(action: ReviewAction): string {
    return actionLabel(action, this.row());
  }

  load(): void {
    const id = this.requestId();
    if (id === null) return;
    this.state.set('loading');
    this.api.details(id).subscribe({
      next: (details) => {
        // the answer for a request the dialog no longer shows is dropped
        if (this.requestId() !== id) return;
        this.details.set(details);
        this.state.set('ready');
      },
      error: (error: unknown) => {
        if (this.requestId() !== id) return;
        this.state.set(error instanceof HttpErrorResponse && error.status === 404 ? 'not-found' : 'error');
      },
    });
  }

  private reset(): void {
    this.pending.set(null);
    this.problem.set('');
    this.formError.set('');
    this.reasonId.set('');
    this.comment.set('');
    this.guaranteeNumber.set('');
    this.releaseReason.set('');
  }

  /** A button was pressed: a step with text opens its form; the others ask for a confirmation. */
  start(action: ReviewAction): void {
    this.reset();
    this.done.set('');
    this.pending.set(action);
    if (action === 'reject') {
      const kind = inRevocation(this.request()?.status) ? 'REVOCATION' : 'ISSUANCE';
      this.reasonOptions.set([]); // the list of an earlier request may be of the other kind
      this.api.reasons(kind).subscribe({
        next: (reasons) => this.reasonOptions.set(reasons.map((reason) => ({ label: reason.text, value: reason.id }))),
        error: () => this.formError.set('دریافت دلایل رد ممکن نشد. بعداً دوباره تلاش کنید.'),
      });
    }
  }

  cancel(): void {
    if (!this.working()) this.reset();
  }

  /** The text a form step needs, or a Persian message saying what is missing. */
  private formProblem(action: ReviewAction): string | null {
    if (action === 'reject') {
      if (!this.reasonId()) return 'دلیل رد را انتخاب کنید.';
      const comment = this.comment().trim();
      if (!comment) return 'توضیح رد را بنویسید.';
      return comment.length > 200 ? 'توضیح رد حداکثر ۲۰۰ نویسه است.' : null;
    }
    if (action === 'issue') return guaranteeNumberError(this.guaranteeNumber());
    const reason = this.releaseReason().trim();
    if (!reason) return 'دلیل آزادسازی را بنویسید.';
    return reason.length > 200 ? 'دلیل آزادسازی حداکثر ۲۰۰ نویسه است.' : null;
  }

  confirm(): void {
    const action = this.pending();
    const id = this.requestId();
    if (!action || id === null || this.working()) return;
    if (formActions.includes(action)) {
      const problem = this.formProblem(action);
      this.formError.set(problem ?? '');
      if (problem) return;
    }
    this.working.set(true);
    this.call(action, id).subscribe({
      next: (result) => {
        this.working.set(false);
        this.reset();
        this.done.set(`${this.label(action)} انجام شد. وضعیت: ${result.statusLabel}`);
        this.changed.emit();
        this.load();
      },
      error: (error: unknown) => {
        this.working.set(false);
        this.pending.set(null);
        this.problem.set(problemDetail(error) ?? 'انجام این کار ممکن نشد. بعداً دوباره تلاش کنید.');
        // someone else may have taken or changed the request: show its current state
        this.load();
      },
    });
  }

  private call(action: ReviewAction, id: string): Observable<ReviewResult> {
    switch (action) {
      case 'take':
        return this.api.take(id);
      case 'reject':
        return this.api.reject(id, this.reasonId(), this.comment().trim());
      case 'issue':
        return this.api.issue(id, normalizeDigits(this.guaranteeNumber().trim()));
      case 'completeRevocation':
        return this.api.completeRevocation(id);
      case 'abandon':
        return this.api.abandon(id);
      case 'forceRelease':
        return this.api.forceRelease(id, this.releaseReason().trim());
    }
  }

  close(): void {
    if (this.working()) return;
    this.closed.emit();
  }
}
