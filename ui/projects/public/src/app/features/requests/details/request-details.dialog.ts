import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, input, output, inject, signal, untracked } from '@angular/core';
import { AlertComponent, BadgeComponent, ButtonComponent, ConfirmDialogComponent, ErrorStateComponent, LoadingStateComponent, ModalComponent } from '@sbui/ui';
import { AgencyRequestDetailsApi, CancelResult, RequestDetails } from '../../../api/agency-requests.api';
import { formatRials } from '@asanzeman/shared/amount';
import { inquiryTitles, resultTexts, resultVariants, skippedNotes } from '@asanzeman/shared/inquiry';
import { problemDetail } from '@asanzeman/shared/problem';
import { actionTexts, requestAction, statusVariant } from './request-details.model';

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';


/**
 * One request of the agency in a dialog over the list, with its companions, its latest inquiries (read-only) and the
 * cancel / revoke action
 * (SRS UC-AZS-13). The dialog is open while `requestId` is set. `changed` fires after a cancel or a revocation
 * request, so the list behind can refresh. A revocation is a stage of the same request (D73), shown here once it is asked for.
 */
@Component({
  selector: 'app-request-details-dialog',
  standalone: true,
  imports: [AlertComponent, BadgeComponent, ButtonComponent, ConfirmDialogComponent, ErrorStateComponent, LoadingStateComponent, ModalComponent],
  templateUrl: './request-details.dialog.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestDetailsDialog {
  private readonly api = inject(AgencyRequestDetailsApi);

  readonly requestId = input<string | null>(null);
  readonly closed = output<void>();
  readonly changed = output<void>();

  readonly open = computed(() => this.requestId() !== null);
  readonly state = signal<LoadState>('loading');
  readonly details = signal<RequestDetails | null>(null);
  readonly confirmOpen = signal(false);
  readonly working = signal(false);
  readonly problem = signal('');
  readonly outcome = signal<CancelResult | null>(null);

  readonly request = computed(() => this.details()?.request ?? null);
  readonly companions = computed(() => this.details()?.companions ?? []);
  /** «استعلامات اخذ شده», read-only: the latest run's inquiries, named, with their result and when it ended. */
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
  readonly action = computed(() => {
    const request = this.request();
    return request ? requestAction(request) : null;
  });
  readonly texts = computed(() => {
    const action = this.action();
    return action ? actionTexts[action] : null;
  });
  readonly variant = computed(() => statusVariant(this.request()?.status));
  readonly amount = computed(() => formatRials(this.request()?.amount));

  constructor() {
    // Show whichever request the list asks for; a different id starts from scratch.
    effect(() => {
      const id = this.requestId();
      untracked(() => {
        this.outcome.set(null);
        this.problem.set('');
        this.confirmOpen.set(false);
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

  ask(): void {
    this.problem.set('');
    this.confirmOpen.set(true);
  }

  dismiss(): void {
    if (!this.working()) this.confirmOpen.set(false);
  }

  confirm(): void {
    const id = this.requestId();
    const action = this.action();
    if (this.working() || id === null || action === null) return;
    this.working.set(true);
    this.problem.set('');
    // the action the user confirmed: if the branch changed the status meanwhile, the server refuses (D86)
    this.api.cancel(id, action).subscribe({
      next: (result) => {
        this.outcome.set(result);
        this.working.set(false);
        this.confirmOpen.set(false);
        this.changed.emit();
        this.load();
      },
      error: (error: unknown) => {
        this.problem.set(problemDetail(error) ?? 'انجام عملیات ممکن نشد. بعداً دوباره تلاش کنید.');
        this.working.set(false);
        this.confirmOpen.set(false);
        if (error instanceof HttpErrorResponse && error.status === 409) this.load();
      },
    });
  }

  close(): void {
    if (this.working()) return;
    this.confirmOpen.set(false);
    this.closed.emit();
  }
}
