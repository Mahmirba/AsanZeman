import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, effect, input, output, inject, signal, untracked } from '@angular/core';
import { AlertComponent, BadgeComponent, ButtonComponent, ConfirmDialogComponent, ErrorStateComponent, LoadingStateComponent, ModalComponent } from '@sbui/ui';
import { AgencyRequestDetailsApi, CancelResult, RequestDetails } from '../../../api/agency-requests.api';
import { problemDetail } from '../../../shared/problem';
import { actionTexts, requestAction, statusVariant } from './request-details.model';

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';

const rials = new Intl.NumberFormat('fa-IR');

/**
 * One request of the agency in a dialog over the list, with its companions and the cancel / revoke action
 * (SRS UC-AZS-13). The dialog is open while `requestId` is set. `changed` fires after a cancel or a revocation
 * request, so the list behind can refresh; `openOther` asks the list to show another request (the new revocation).
 */
@Component({
  selector: 'app-request-details-dialog',
  standalone: true,
  imports: [AlertComponent, BadgeComponent, ButtonComponent, ConfirmDialogComponent, ErrorStateComponent, LoadingStateComponent, ModalComponent],
  templateUrl: './request-details.dialog.html',
  styles: [
    '.details__badges { display: flex; gap: var(--sbui-space-2); align-items: center; flex-wrap: wrap; }',
    '.details__card { display: grid; gap: var(--sbui-space-3); padding: var(--sbui-layout-card-gap); }',
    '.details__facts { display: grid; gap: var(--sbui-space-3) var(--sbui-space-6); grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); margin: 0; }',
    '.details__facts dt { color: var(--sbui-color-gray-600); font-size: var(--sbui-font-size-sm); }',
    '.details__facts dd { margin: 0; }',
    '.details__table-wrap { overflow-x: auto; }',
    '.details__table { width: 100%; border-collapse: collapse; }',
    '.details__table th, .details__table td { text-align: start; white-space: nowrap; padding: var(--sbui-space-2) var(--sbui-space-3); border-bottom: 1px solid var(--sbui-color-gray-200); }',
    '.section-title { margin: 0; font-size: var(--sbui-font-size-md); }',
    '.details__link { background: none; border: 0; padding: 0; color: inherit; text-decoration: underline; cursor: pointer; font: inherit; }',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestDetailsDialog {
  private readonly api = inject(AgencyRequestDetailsApi);

  readonly requestId = input<string | null>(null);
  readonly closed = output<void>();
  readonly changed = output<void>();
  readonly openOther = output<string>();

  readonly open = computed(() => this.requestId() !== null);
  readonly state = signal<LoadState>('loading');
  readonly details = signal<RequestDetails | null>(null);
  readonly confirmOpen = signal(false);
  readonly working = signal(false);
  readonly problem = signal('');
  readonly outcome = signal<CancelResult | null>(null);

  readonly request = computed(() => this.details()?.request ?? null);
  readonly companions = computed(() => this.details()?.companions ?? []);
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
  readonly amount = computed(() => {
    const amount = this.request()?.amount;
    return amount === undefined ? '' : rials.format(amount);
  });

  constructor() {
    // Show whichever request the list asks for; a different id (for example the new revocation) starts from scratch.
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
    if (this.working() || id === null) return;
    this.working.set(true);
    this.problem.set('');
    this.api.cancel(id).subscribe({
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

  /** Go to the revocation request that was just created. */
  showRevocation(id: string | undefined): void {
    if (id) this.openOther.emit(id);
  }

  close(): void {
    if (this.working()) return;
    this.confirmOpen.set(false);
    this.closed.emit();
  }
}
