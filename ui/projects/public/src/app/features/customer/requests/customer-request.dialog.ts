import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { AlertComponent, BadgeComponent, ButtonComponent, ErrorStateComponent, IconComponent, LoadingStateComponent, ModalComponent } from '@sbui/ui';
import { Subscription, switchMap, takeWhile, timer } from 'rxjs';
import { RequestDetails } from '../../../api/agency-requests.api';
import { CustomerRequestsApi, InquiryRun, SubmitResult } from '../../../api/customer-requests.api';
import { formatRials } from '@asanzeman/shared/amount';
import { problemDetail } from '@asanzeman/shared/problem';
import { statusVariant } from '../../requests/details/request-details.model';
import { CollateralPanel } from './collateral.panel';
import { canInquire, inquiryRows, resultTexts, resultVariants, runIsOver, runMessage } from './inquiry.model';

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';

/** How often a running inquiry is asked for its progress. */
export const POLL_MILLISECONDS = 1500;

/**
 * One of the customer's requests in a dialog over the list: its facts and companions, and, while the request waits
 * for them, the customer's inquiries (SRS 5.1): start, watch the nine results arrive, read the decision.
 */
@Component({
  selector: 'app-customer-request-dialog',
  standalone: true,
  imports: [AlertComponent, BadgeComponent, ButtonComponent, CollateralPanel, ErrorStateComponent, IconComponent, LoadingStateComponent, ModalComponent],
  templateUrl: './customer-request.dialog.html',
  styles: [
    '.inquiry__list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--sbui-space-2); }',
    '.inquiry__item { display: flex; align-items: center; justify-content: space-between; gap: var(--sbui-space-3); padding: var(--sbui-space-2) var(--sbui-space-3); border: 1px solid var(--sbui-color-gray-200); border-radius: var(--sbui-radius-lg); }',
    '.inquiry__name { display: grid; gap: var(--sbui-space-1); }',
    '.inquiry__note { color: var(--sbui-color-gray-600); font-size: var(--sbui-font-size-sm); }',
    '.inquiry__progress { display: inline-flex; align-items: center; gap: var(--sbui-space-2); color: var(--sbui-color-gray-600); }',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerRequestDialog {
  private readonly api = inject(CustomerRequestsApi);

  readonly requestId = input<string | null>(null);
  readonly closed = output<void>();
  /** The request changed (an inquiry run rejected it): the list behind should refresh. */
  readonly changed = output<void>();

  readonly open = computed(() => this.requestId() !== null);
  readonly state = signal<LoadState>('loading');
  readonly details = signal<RequestDetails | null>(null);
  readonly run = signal<InquiryRun | null>(null);
  readonly starting = signal(false);
  readonly problem = signal('');
  /** The request was sent to the branch from this dialog. */
  readonly sent = signal<SubmitResult | null>(null);

  readonly request = computed(() => this.details()?.request ?? null);
  readonly companions = computed(() => this.details()?.companions ?? []);
  readonly title = computed(() => (this.request()?.trackingCode ? `درخواست ${this.request()?.trackingCode}` : 'جزئیات درخواست'));
  readonly variant = computed(() => statusVariant(this.request()?.status));
  readonly amount = computed(() => formatRials(this.request()?.amount));
  readonly inquirable = computed(() => canInquire(this.request()));
  readonly rows = computed(() => inquiryRows(this.run()));
  readonly running = computed(() => this.starting() || (this.run() !== null && !runIsOver(this.run())));
  readonly finished = computed(() => runIsOver(this.run()));
  readonly message = computed(() => runMessage(this.run()));
  readonly decision = computed(() => this.run()?.decision ?? null);
  readonly resultTexts = resultTexts;
  readonly resultVariants = resultVariants;

  private polling: Subscription | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopPolling());
    // Show whichever request the list asks for; a different id starts from scratch.
    effect(() => {
      const id = this.requestId();
      untracked(() => {
        this.stopPolling();
        this.run.set(null);
        this.problem.set('');
        this.starting.set(false);
        this.sent.set(null);
        this.details.set(null);
        if (id !== null) this.load();
      });
    });
  }

  load(): void {
    const id = this.requestId();
    if (id === null) return;
    this.state.set('loading');
    this.api.details(id).subscribe({
      next: (details) => {
        this.details.set(details);
        this.state.set('ready');
      },
      error: (error: unknown) => this.state.set(error instanceof HttpErrorResponse && error.status === 404 ? 'not-found' : 'error'),
    });
  }

  /** Start the inquiries (a second start while one runs returns that run, so a double click is harmless). */
  start(): void {
    const id = this.requestId();
    if (id === null || this.running()) return;
    this.problem.set('');
    this.run.set(null);
    this.starting.set(true);
    this.api.startInquiries(id).subscribe({
      next: (run) => {
        this.starting.set(false);
        this.run.set(run);
        if (runIsOver(run)) this.runEnded(run);
        else this.poll(id, run.runId);
      },
      error: (error: unknown) => {
        this.starting.set(false);
        this.problem.set(problemDetail(error) ?? 'شروع استعلام ممکن نشد. بعداً دوباره تلاش کنید.');
        // not inquirable any more (for example rejected meanwhile): show the request as it is now
        if (error instanceof HttpErrorResponse && error.status === 409) this.load();
      },
    });
  }

  /** The collateral was chosen and the request went to the branch: show its new status and refresh the list. */
  submitted(result: SubmitResult): void {
    this.sent.set(result);
    this.stopPolling();
    this.load();
    this.changed.emit();
  }

  private poll(requestId: string, runId: string): void {
    this.stopPolling();
    this.polling = timer(POLL_MILLISECONDS, POLL_MILLISECONDS)
      .pipe(
        switchMap(() => this.api.inquiryRun(requestId, runId)),
        takeWhile((run) => !runIsOver(run), true),
      )
      .subscribe({
        next: (run) => {
          this.run.set(run);
          if (runIsOver(run)) this.runEnded(run);
        },
        error: (error: unknown) => {
          this.problem.set(problemDetail(error) ?? 'دریافت نتیجهٔ استعلام ممکن نشد. بعداً دوباره تلاش کنید.');
        },
      });
  }

  /** A finished run may have rejected the request: reload it and tell the list. */
  private runEnded(run: InquiryRun): void {
    if (run.decision === 'REJECT') {
      this.load();
      this.changed.emit();
    }
  }

  private stopPolling(): void {
    this.polling?.unsubscribe();
    this.polling = undefined;
  }

  close(): void {
    this.stopPolling();
    this.closed.emit();
  }
}
