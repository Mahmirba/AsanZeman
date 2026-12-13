import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePickerComponent, FormFieldComponent, InputComponent, MultiselectComponent, type MultiselectOption } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridDataSource, MyGridRowAction } from '@sbui/patterns';
import { AlertComponent, ConfirmDialogComponent } from '@sbui/ui';
import { map } from 'rxjs';
import { problemDetail } from '@asanzeman/shared/problem';
import { pickedDay } from '@asanzeman/shared/day';
import {
  AgencyRequestDetailsApi,
  AgencyRequestFilters,
  AgencyRequestsApi,
  RequestStatus,
  RequestSummary,
  emptyFilters,
  filterError,
} from '../../../api/agency-requests.api';
import { RequestDetailsDialog } from '../details/request-details.dialog';
import { actionTexts, requestAction } from '../details/request-details.model';
import { gridLabels, requestColumns } from '../requests.page';

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل آژانس' }, { label: 'ثبت درخواست ابطال ضمانت‌نامه' }];

/**
 * The page's rows (D69): the agency's guarantees, i.e. issuance requests a branch user has acted on. «در حال اقدام»
 * and «صادر شده» may be revoked; «در انتظار بررسی درخواست ابطال» and «ابطال شده» are there to be followed.
 */
export const revocationStatuses: readonly RequestStatus[] = ['UNDER_ACTION', 'ISSUED', 'REVOCATION_PENDING', 'REVOKED'];

/** The status search (UC-AZS-11, alternative flow 2): one or more of the page's statuses. */
export const revocationStatusOptions: readonly MultiselectOption[] = [
  { label: 'در حال اقدام', value: 'UNDER_ACTION' },
  { label: 'صادر شده', value: 'ISSUED' },
  { label: 'در انتظار بررسی درخواست ابطال ضمانت‌نامه', value: 'REVOCATION_PENDING' },
  { label: 'ابطال شده', value: 'REVOKED' },
];

/** The statuses to ask for: the ones picked, never one outside the page; none picked means all of them. */
export function statusesToList(picked: AgencyRequestFilters['status']): readonly RequestStatus[] {
  const chosen = (typeof picked === 'string' ? [picked] : (picked ?? [])).filter((s): s is RequestStatus =>
    revocationStatuses.includes(s as RequestStatus),
  );
  return chosen.length ? chosen : revocationStatuses;
}

/** The SRS question before «تایید و ارسال» of a revocation (UC-AZS-11, step 4). */
export function revocationQuestion(row: RequestSummary): string {
  return `آیا از ثبت درخواست ابطال ضمانت‌نامه به شماره ${row.trackingCode ?? ''} اطمینان دارید؟ پس از تایید، درخواست برای شعبهٔ مربوطه ارسال خواهد شد.`;
}

/**
 * «ثبت درخواست ابطال ضمانت‌نامه» (SRS UC-AZS-11, D69): the agency's guarantees. «ثبت درخواست ابطال» on a guarantee in
 * action or issued asks the SRS question and, on «تایید و ارسال», sends the revocation to the branch; the guarantee then
 * waits for it («در انتظار بررسی درخواست ابطال ضمانت‌نامه»). Every row has «مشاهده جزئیات». The server decides again
 * under its row lock.
 */
@Component({
  selector: 'app-revocation-page',
  standalone: true,
  imports: [AlertComponent, ConfirmDialogComponent, DatePickerComponent, FormFieldComponent, FormsModule, InputComponent, MultiselectComponent, MyGridComponent, PageHeaderComponent, RequestDetailsDialog],
  templateUrl: './revocation.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RevocationPage {
  private readonly list = inject(AgencyRequestsApi);
  private readonly details = inject(AgencyRequestDetailsApi);

  readonly grid = viewChild(MyGridComponent);
  readonly columns = requestColumns.filter((c) => c.id !== 'type');
  readonly labels = { ...gridLabels, emptyDescription: 'ضمانت‌نامه‌ای برای این آژانس پیدا نشد.' };
  readonly breadcrumbs = breadcrumbs;
  readonly statusOptions = revocationStatusOptions;
  readonly rowId = (row: RequestSummary): string => row.id ?? '';

  readonly draft = signal<AgencyRequestFilters>({ ...emptyFilters, status: [] });
  readonly applied = signal<AgencyRequestFilters>({ ...emptyFilters, status: [] });
  readonly filterProblem = signal('');
  readonly detailsId = signal<string | null>(null);
  /** The guarantee waiting for «تایید و ارسال». */
  readonly asking = signal<RequestSummary | null>(null);
  readonly question = computed(() => {
    const row = this.asking();
    return row ? revocationQuestion(row) : '';
  });
  readonly confirmTitle = actionTexts.revoke.title;
  readonly working = signal(false);
  readonly done = signal('');
  readonly problem = signal('');

  readonly rowActions: readonly MyGridRowAction<RequestSummary>[] = [
    {
      id: 'revoke',
      label: actionTexts.revoke.button,
      icon: 'refresh',
      variant: 'ghost',
      visible: (row) => requestAction(row) === 'revoke',
      ariaLabel: (row) => `${actionTexts.revoke.button} برای ${row.trackingCode ?? ''}`,
      handler: (row) => this.ask(row),
    },
    {
      id: 'view',
      label: 'مشاهده جزئیات',
      icon: 'eye',
      variant: 'ghost',
      ariaLabel: (row) => `مشاهده جزئیات ${row.trackingCode ?? ''}`,
      handler: (row) => this.detailsId.set(row.id ?? null),
    },
  ];

  readonly dataSource: MyGridDataSource<RequestSummary, AgencyRequestFilters> = (query) =>
    this.list
      .list({ ...query.filters, type: 'ISSUANCE', status: statusesToList(query.filters.status) }, query.page, query.pageSize)
      .pipe(map((page) => ({ rows: page.items ?? [], total: page.total ?? 0 })));

  setDate(key: 'registeredFrom' | 'registeredTo', value: unknown): void {
    this.setFilter(key, pickedDay(value));
  }

  setStatuses(value: unknown): void {
    this.draft.update((draft) => ({ ...draft, status: Array.isArray(value) ? (value as RequestStatus[]) : [] }));
  }

  setFilter<K extends keyof AgencyRequestFilters>(key: K, value: AgencyRequestFilters[K] | null | undefined): void {
    this.draft.update((draft) => ({ ...draft, [key]: value ?? '' }));
  }

  apply(): void {
    const problem = filterError(this.draft());
    this.filterProblem.set(problem ?? '');
    if (!problem) this.applied.set({ ...this.draft() });
  }

  reset(): void {
    this.filterProblem.set('');
    this.draft.set({ ...emptyFilters, status: [] });
    this.applied.set({ ...emptyFilters, status: [] });
  }

  ask(row: RequestSummary): void {
    this.done.set('');
    this.problem.set('');
    this.asking.set(row);
  }

  /** «خیر»: nothing happens. */
  dismiss(): void {
    if (!this.working()) this.asking.set(null);
  }

  /** «تایید و ارسال». */
  confirm(): void {
    const row = this.asking();
    if (!row?.id || this.working()) return;
    this.working.set(true);
    this.details.cancel(row.id).subscribe({
      next: () => {
        this.working.set(false);
        this.asking.set(null);
        this.done.set(`درخواست ابطال ${row.trackingCode ?? ''} ثبت شد و در انتظار بررسی شعبه است.`);
        this.grid()?.reload();
      },
      error: (error: unknown) => {
        this.working.set(false);
        this.asking.set(null);
        this.problem.set(problemDetail(error) ?? 'ثبت درخواست ابطال ممکن نشد. بعداً دوباره تلاش کنید.');
        this.grid()?.reload();
      },
    });
  }

  closeDetails(): void {
    this.detailsId.set(null);
  }

  showRequest(id: string): void {
    this.detailsId.set(id);
  }

  /** A guarantee was revoked in the details dialog: show the current state in the list. */
  changed(): void {
    this.grid()?.reload();
  }
}
