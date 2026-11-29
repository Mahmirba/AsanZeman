import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { AlertComponent, BadgeComponent, ButtonComponent, ConfirmDialogComponent, ErrorStateComponent, LoadingStateComponent } from '@sbui/ui';
import { AgencyRequestDetailsApi, CancelResult, RequestDetails } from '../../../api/agency-requests.api';
import { problemDetail } from '../../../shared/problem';
import { actionTexts, requestAction, statusVariant } from './request-details.model';

type LoadState = 'loading' | 'ready' | 'not-found' | 'error';

const rials = new Intl.NumberFormat('fa-IR');

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل آژانس' }, { label: 'پیگیری درخواست‌ها' }, { label: 'جزئیات درخواست' }];

/** One request of the agency, with its companions, and the cancel / revoke action (SRS UC-AZS-13). */
@Component({
  selector: 'app-request-details-page',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, AlertComponent, BadgeComponent, ButtonComponent, ConfirmDialogComponent, ErrorStateComponent, LoadingStateComponent],
  templateUrl: './request-details.page.html',
  styles: [
    '.details__head { display: flex; gap: var(--sbui-space-2); align-items: center; flex-wrap: wrap; }',
    '.details__card { padding: var(--sbui-layout-card-gap); }',
    '.details__facts { display: grid; gap: var(--sbui-space-3) var(--sbui-space-6); grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); margin: 0; }',
    '.details__facts dt { color: var(--sbui-color-gray-600); font-size: var(--sbui-font-size-sm); }',
    '.details__facts dd { margin: 0; }',
    '.details__table-wrap { overflow-x: auto; }',
    '.details__table { width: 100%; border-collapse: collapse; }',
    '.details__table th, .details__table td { text-align: start; padding: var(--sbui-space-2) var(--sbui-space-3); border-bottom: 1px solid var(--sbui-color-gray-200); }',
    '.details__actions { display: flex; gap: var(--sbui-space-2); flex-wrap: wrap; }',
    '.section-title { margin: 0 0 var(--sbui-space-3); font-size: var(--sbui-font-size-md); }',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestDetailsPage {
  private readonly api = inject(AgencyRequestDetailsApi);
  private readonly route = inject(ActivatedRoute);
  private id = '';

  readonly state = signal<LoadState>('loading');
  readonly details = signal<RequestDetails | null>(null);
  readonly confirmOpen = signal(false);
  readonly working = signal(false);
  readonly problem = signal('');
  readonly outcome = signal<CancelResult | null>(null);

  readonly breadcrumbs = breadcrumbs;
  readonly request = computed(() => this.details()?.request ?? null);
  readonly title = computed(() => (this.request()?.trackingCode ? `درخواست ${this.request()?.trackingCode}` : 'جزئیات درخواست'));
  readonly companions = computed(() => this.details()?.companions ?? []);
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
    // The same page instance is reused when the id changes (for example from an issuance to its revocation).
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.id = params.get('id') ?? '';
      this.outcome.set(null);
      this.problem.set('');
      this.confirmOpen.set(false);
      this.load();
    });
  }

  load(): void {
    this.state.set('loading');
    this.api.details(this.id).subscribe({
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
    if (this.working()) return;
    this.working.set(true);
    this.problem.set('');
    this.api.cancel(this.id).subscribe({
      next: (result) => {
        this.outcome.set(result);
        this.working.set(false);
        this.confirmOpen.set(false);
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
}
