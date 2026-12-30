import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckboxComponent } from '@sbui/forms';
import { AccordionComponent, PanelDirective } from '@sbui/patterns';
import { AlertComponent, BadgeComponent, ButtonComponent, ErrorStateComponent, IconComponent, LoadingStateComponent, ModalComponent } from '@sbui/ui';
import { Subscription, map, switchMap, take, takeWhile, timer } from 'rxjs';
import { CustomerRequestDetails, CustomerRequestsApi, InquiryRun, SubmitResult } from '../../../api/customer-requests.api';
import { formatRials } from '@asanzeman/shared/amount';
import { problemDetail } from '@asanzeman/shared/problem';
import { statusVariant } from '../../requests/details/request-details.model';
import { CollateralPanel } from './collateral.panel';
import { canInquire, inquiryRows, resultTexts, resultVariants, runIsOver, runMessage } from './inquiry.model';

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';

/** The dialog's steps, each a panel of the accordion: facts, companions, inquiries, «شرایط و ضوابط», collateral. */
export type CustomerStep = 'facts' | 'companions' | 'inquiries' | 'terms' | 'collateral';

/**
 * «شرایط و ضوابط» (SRS UC-AZS-9, step 5), shown after the inquiries and before the deposits. The fee is the server's
 * setting (D68); while it is unknown the sentence leaves the amount out.
 */
export function termsParagraphs(fee: number | null): readonly string[] {
  return [
  'پیش از ثبت درخواست صدور ضمانت‌نامه، وضعیت مشتری (متقاضی دریافت ضمانت‌نامه) از نهادهای ذی‌صلاح استعلام گرفته می‌شود و در صورت تأیید و احراز شرایط لازم، ثبت درخواست امکان‌پذیر است.',
  'در صورت تأیید درخواست صدور ضمانت‌نامه توسط شعبهٔ مربوطه، باید ظرف ۴۸ ساعت، فرم‌ها و قراردادهای مربوطه توسط مشتری در اپلیکیشن موبایلت بانک تأیید و امضای دیجیتال شود.',
    fee === null
      ? 'کارمزد صدور ضمانت‌نامهٔ بازگشت از سفر پس از بررسی و تأیید توسط شعبهٔ بانک از یکی از حساب‌های شما نزد بانک کسر می‌گردد.'
      : `کارمزد صدور ضمانت‌نامهٔ بازگشت از سفر، معادل ${formatRials(fee)} ریال است که پس از بررسی و تأیید توسط شعبهٔ بانک از یکی از حساب‌های شما نزد بانک کسر می‌گردد.`,
  ];
}

/** What the dialog is opened for: «ادامه عملیات» (inquiries, terms, collateral) or «مشاهده جزئیات» only. */
export type CustomerDialogMode = 'continue' | 'view';

/** How often a running inquiry is asked for its progress. */
export const POLL_MILLISECONDS = 1500;

/**
 * One of the customer's requests in a dialog over the list (SRS UC-AZS-9): its facts and companions, and with
 * «ادامه عملیات», while the request waits for them, the customer's inquiries (5.1), then «شرایط و ضوابط» with
 * «قبول شرایط» and «ادامه», then the collateral and «ثبت درخواست». In every status it shows the request's latest
 * inquiry run with its results and date (D67).
 */
@Component({
  selector: 'app-customer-request-dialog',
  standalone: true,
  imports: [AccordionComponent, AlertComponent, BadgeComponent, ButtonComponent, CheckboxComponent, CollateralPanel, FormsModule, ErrorStateComponent, IconComponent, LoadingStateComponent, ModalComponent, PanelDirective],
  templateUrl: './customer-request.dialog.html',
  styles: [
    '.inquiry__list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--sbui-space-2); grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr)); }',
    '.inquiry__item { display: flex; align-items: center; justify-content: space-between; gap: var(--sbui-space-3); padding: var(--sbui-space-2) var(--sbui-space-3); border: 1px solid var(--sbui-color-gray-200); border-radius: var(--sbui-radius-lg); }',
    '.inquiry__name { display: grid; gap: var(--sbui-space-1); }',
    '.inquiry__note { color: var(--sbui-color-gray-600); font-size: var(--sbui-font-size-sm); }',
    '.inquiry__summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sbui-space-2); margin: 0; color: var(--sbui-color-gray-600); font-size: var(--sbui-font-size-sm); }',
    '.terms__list { margin: 0; padding-inline-start: var(--sbui-space-6); display: grid; gap: var(--sbui-space-3); line-height: 1.9; }',
    '.terms__box { padding: var(--sbui-space-4); border-radius: var(--sbui-radius-lg); background: var(--sbui-color-gray-50); }',
    '.step__actions { display: flex; justify-content: flex-end; }',
    '.inquiry__progress { display: inline-flex; align-items: center; gap: var(--sbui-space-2); color: var(--sbui-color-gray-600); }',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerRequestDialog {
  private readonly api = inject(CustomerRequestsApi);

  readonly requestId = input<string | null>(null);
  readonly mode = input<CustomerDialogMode>('continue');
  readonly closed = output<void>();
  /** The request changed (an inquiry run rejected it): the list behind should refresh. */
  readonly changed = output<void>();

  readonly open = computed(() => this.requestId() !== null);
  readonly state = signal<LoadState>('loading');
  readonly details = signal<CustomerRequestDetails | null>(null);
  readonly run = signal<InquiryRun | null>(null);
  readonly starting = signal(false);
  /** Following a running inquiry failed (a lost connection): it is not shown as running, so it can be started again. */
  readonly followFailed = signal(false);
  readonly problem = signal('');
  /** The request was sent to the branch from this dialog. */
  readonly sent = signal<SubmitResult | null>(null);
  /** «قبول شرایط» is ticked; «ادامه» then shows the collateral. */
  readonly termsTicked = signal(false);
  readonly termsAccepted = signal(false);
  /** The issuance fee in rials, read when the request waits for the customer (D68). */
  readonly fee = signal<number | null>(null);
  readonly terms = computed(() => termsParagraphs(this.fee()));

  readonly request = computed(() => this.details()?.request ?? null);
  readonly companions = computed(() => this.details()?.companions ?? []);
  /** The collateral the customer chose, read-only, once it is chosen (4.3); the totals are what the bank holds. */
  readonly collateral = computed(() =>
    (this.details()?.collateral ?? []).map((item) => ({
      deposit: item.depositNumber,
      kind: item.kind === 'CASH' ? 'وجه نقد' : 'توثیق سپرده',
      allocated: formatRials(item.allocated),
      collateral: formatRials(item.collateral),
    })),
  );
  readonly collateralTotal = computed(() =>
    formatRials((this.details()?.collateral ?? []).reduce((sum, item) => sum + item.collateral, 0)),
  );
  readonly title = computed(() => (this.request()?.trackingCode ? `درخواست ${this.request()?.trackingCode}` : 'جزئیات درخواست'));
  readonly variant = computed(() => statusVariant(this.request()?.status));
  readonly amount = computed(() => formatRials(this.request()?.amount));
  readonly inquirable = computed(() => this.mode() === 'continue' && canInquire(this.request()));
  readonly rows = computed(() => inquiryRows(this.run()));
  readonly running = computed(() => this.starting() || (this.run() !== null && !runIsOver(this.run()) && !this.followFailed()));
  readonly finished = computed(() => runIsOver(this.run()));
  readonly message = computed(() => runMessage(this.run()));
  readonly decision = computed(() => this.run()?.decision ?? null);
  /** Seconds left before a blocked customer may run the inquiries again; the server's count, ticking down here. */
  readonly waitSeconds = signal(0);
  readonly startLabel = computed(() => {
    if (!this.finished()) return 'شروع استعلام';
    const wait = this.waitSeconds();
    return wait > 0 ? `انجام دوبارهٔ استعلام (${wait} ثانیه)` : 'انجام دوبارهٔ استعلام';
  });
  /** How many of the nine inquiries have a result in the run on screen. */
  readonly answered = computed(() => this.rows().filter((row) => row.result !== null).length);
  /** «شرایط و ضوابط» and the collateral are steps only of «ادامه عملیات», until the request goes to the branch. */
  readonly continuing = computed(() => this.inquirable() && this.sent() === null);
  readonly passed = computed(() => this.decision() === 'PROCEED');
  /** The step the customer is on; the accordion opens it whenever it changes. A rejection keeps the inquiries open. */
  readonly currentStep = computed<CustomerStep>(() => {
    if (this.decision() === 'REJECT') return 'inquiries';
    if (!this.continuing()) return 'facts';
    if (!this.passed()) return 'inquiries';
    return this.termsAccepted() ? 'collateral' : 'terms';
  });
  readonly openSteps = signal<readonly string[]>(['facts']);
  readonly companionsLabel = computed(() => {
    const count = this.companions().length;
    return count ? `۲. همراهان (${count} نفر)` : '۲. همراهان';
  });
  readonly inquiriesLabel = computed(() => {
    const state = this.running()
      ? 'در حال انجام'
      : this.decision() === 'PROCEED'
        ? 'انجام شد'
        : this.decision() === 'REJECT'
          ? 'رد شد'
          : this.decision() === 'BLOCKED' || this.run()?.status === 'STALE'
            ? 'نیاز به تلاش دوباره'
            : 'انجام نشده';
    return `۳. استعلام‌ها (${state})`;
  });
  readonly termsLabel = computed(() => (this.termsAccepted() ? '۴. شرایط و ضوابط (پذیرفته شد)' : '۴. شرایط و ضوابط'));
  readonly resultTexts = resultTexts;
  readonly resultVariants = resultVariants;

  private polling: Subscription | undefined;
  private countdown: Subscription | undefined;

  constructor() {
    effect(() => {
      const step = this.currentStep();
      untracked(() => this.openSteps.set([step]));
    });
    inject(DestroyRef).onDestroy(() => {
      this.stopPolling();
      this.stopCountdown();
    });
    // Show whichever request the list asks for; a different id starts from scratch.
    effect(() => {
      const id = this.requestId();
      untracked(() => {
        this.stopPolling();
        this.stopCountdown();
        this.run.set(null);
        this.followFailed.set(false);
        this.problem.set('');
        this.starting.set(false);
        this.sent.set(null);
        this.termsTicked.set(false);
        this.termsAccepted.set(false);
        this.details.set(null);
        if (id !== null) {
          this.load();
          this.loadLatestRun(id);
        }
      });
    });
  }

  /** Read the request; `quiet` refreshes it in place, without the loading state that would rebuild the steps. */
  load(quiet = false): void {
    const id = this.requestId();
    if (id === null) return;
    if (!quiet) this.state.set('loading');
    this.api.details(id).subscribe({
      next: (details) => {
        // the answer for a request the dialog no longer shows is dropped
        if (this.requestId() !== id) return;
        this.details.set(details);
        this.state.set('ready');
        if (this.inquirable() && this.fee() === null) this.loadFee();
      },
      error: (error: unknown) => {
        if (this.requestId() !== id) return;
        this.state.set(error instanceof HttpErrorResponse && error.status === 404 ? 'not-found' : 'error');
      },
    });
  }

  /**
   * The latest run, so the customer sees how their inquiries went in any status (D67). It is only a view: a run the
   * customer started meanwhile wins, and a run still going is followed until it ends. A failure leaves the section out.
   */
  private loadLatestRun(id: string): void {
    this.api.latestInquiryRun(id).subscribe({
      next: (run) => {
        if (run === null || this.requestId() !== id || this.run() !== null || this.starting()) return;
        this.show(run);
        if (!runIsOver(run)) this.poll(id, run.runId);
      },
      error: () => undefined,
    });
  }

  private loadFee(): void {
    this.api.terms().subscribe({ next: (terms) => this.fee.set(terms.issuanceFee), error: () => undefined });
  }

  /**
   * Start the inquiries (a second start while one runs returns that run, so a double click is harmless). The last
   * run stays on screen until the new one is there, and stays when the server refuses to start one.
   */
  start(): void {
    const id = this.requestId();
    if (id === null || this.running() || this.waitSeconds() > 0) return;
    this.problem.set('');
    this.starting.set(true);
    this.api.startInquiries(id).subscribe({
      next: (run) => {
        if (this.requestId() !== id) return;
        this.starting.set(false);
        this.show(run);
        if (runIsOver(run)) this.runEnded(run);
        else this.poll(id, run.runId);
      },
      error: (error: unknown) => {
        if (this.requestId() !== id) return;
        this.starting.set(false);
        this.problem.set(problemDetail(error) ?? 'شروع استعلام ممکن نشد. بعداً دوباره تلاش کنید.');
        // not inquirable any more (for example rejected meanwhile): show the request as it is now
        if (error instanceof HttpErrorResponse && error.status === 409) this.load();
      },
    });
  }

  /** «ادامه» after «قبول شرایط». */
  acceptTerms(): void {
    if (this.termsTicked()) this.termsAccepted.set(true);
  }

  /** The collateral was chosen and the request went to the branch: show its new status and refresh the list. */
  submitted(result: SubmitResult): void {
    this.sent.set(result);
    this.stopPolling();
    this.load(true);
    this.changed.emit();
  }

  private poll(requestId: string, runId: string): void {
    this.stopPolling();
    this.followFailed.set(false);
    this.polling = timer(POLL_MILLISECONDS, POLL_MILLISECONDS)
      .pipe(
        switchMap(() => this.api.inquiryRun(requestId, runId)),
        takeWhile((run) => !runIsOver(run), true),
      )
      .subscribe({
        next: (run) => {
          this.show(run);
          if (runIsOver(run)) this.runEnded(run);
        },
        error: (error: unknown) => {
          // the run may still be going on the server: «شروع استعلام» picks it up again instead of starting another
          this.followFailed.set(true);
          this.problem.set(problemDetail(error) ?? 'دریافت نتیجهٔ استعلام ممکن نشد. بعداً دوباره تلاش کنید.');
        },
      });
  }

  /** A finished run may have rejected the request: reload it and tell the list. */
  private runEnded(run: InquiryRun): void {
    if (run.decision === 'REJECT') {
      this.load(true);
      this.changed.emit();
    }
  }

  /** Show a run and, after a blocked one, count down the seconds the server says the customer still waits. */
  private show(run: InquiryRun): void {
    this.run.set(run);
    this.stopCountdown();
    const wait = Math.max(0, Math.ceil(run.retryInSeconds ?? 0));
    this.waitSeconds.set(wait);
    if (wait > 0) {
      this.countdown = timer(1000, 1000)
        .pipe(
          take(wait),
          map((tick) => wait - tick - 1),
        )
        .subscribe((left) => this.waitSeconds.set(left));
    }
  }

  private stopCountdown(): void {
    this.countdown?.unsubscribe();
    this.countdown = undefined;
    this.waitSeconds.set(0);
  }

  private stopPolling(): void {
    this.polling?.unsubscribe();
    this.polling = undefined;
  }

  close(): void {
    this.stopPolling();
    this.stopCountdown();
    this.closed.emit();
  }
}
