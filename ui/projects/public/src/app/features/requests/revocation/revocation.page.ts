import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePickerComponent, FormFieldComponent, InputComponent } from '@sbui/forms';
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
  CancelResult,
  RequestSummary,
  emptyFilters,
  filterError,
} from '../../../api/agency-requests.api';
import { RequestDetailsDialog } from '../details/request-details.dialog';
import { requestAction } from '../details/request-details.model';
import { gridLabels, requestColumns } from '../requests.page';

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل آژانس' }, { label: 'ثبت درخواست ابطال ضمانت‌نامه' }];

/** Issued guarantees, and those whose revocation the branch is reviewing (D64, D65): the page's rows. */
export const revocationStatuses = ['ISSUED', 'REVOCATION_PENDING'] as const;

/** The SRS question before «تایید و ارسال» (UC-AZS-11, step 4). */
export function revocationQuestion(row: RequestSummary): string {
  return `آیا از ثبت درخواست ابطال ضمانت‌نامه به شماره ${row.trackingCode ?? ''} اطمینان دارید؟ پس از تایید، درخواست برای شعبهٔ مربوطه ارسال خواهد شد.`;
}

/** What happened, as the agency should read it. */
export function outcomeText(result: CancelResult, row: RequestSummary): string {
  return result.outcome === 'CANCELLED'
    ? `درخواست ${row.trackingCode ?? ''} لغو شد و پیامک آن برای مشتری ارسال شد.`
    : `درخواست ابطال ضمانت‌نامهٔ ${row.trackingCode ?? ''} ثبت شد و در انتظار بررسی شعبه است.`;
}

/**
 * «ثبت درخواست ابطال ضمانت‌نامه» (SRS UC-AZS-11): the agency's issued guarantees (D64), each with «ثبت درخواست
 * ابطال», and those already waiting for it, «در انتظار بررسی درخواست ابطال ضمانت‌نامه», without it (D65); and
 * «مشاهده جزئیات». A request that is not
 * issued yet is withdrawn from its details («ثبت درخواست انصراف»). The server decides again under its row lock.
 */
@Component({
  selector: 'app-revocation-page',
  standalone: true,
  imports: [AlertComponent, ConfirmDialogComponent, DatePickerComponent, FormFieldComponent, FormsModule, InputComponent, MyGridComponent, PageHeaderComponent, RequestDetailsDialog],
  templateUrl: './revocation.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RevocationPage {
  private readonly list = inject(AgencyRequestsApi);
  private readonly details = inject(AgencyRequestDetailsApi);

  readonly grid = viewChild(MyGridComponent);
  readonly columns = requestColumns.filter((c) => c.id !== 'type');
  readonly labels = { ...gridLabels, emptyDescription: 'هنوز ضمانت‌نامهٔ صادرشده‌ای برای این آژانس وجود ندارد.' };
  readonly breadcrumbs = breadcrumbs;
  readonly rowId = (row: RequestSummary): string => row.id ?? '';

  readonly draft = signal<AgencyRequestFilters>({ ...emptyFilters });
  readonly applied = signal<AgencyRequestFilters>({ ...emptyFilters });
  readonly filterProblem = signal('');
  readonly detailsId = signal<string | null>(null);
  /** The request waiting for «تایید و ارسال». */
  readonly asking = signal<RequestSummary | null>(null);
  readonly question = computed(() => {
    const row = this.asking();
    return row ? revocationQuestion(row) : '';
  });
  readonly working = signal(false);
  readonly done = signal('');
  readonly problem = signal('');

  readonly rowActions: readonly MyGridRowAction<RequestSummary>[] = [
    {
      id: 'revoke',
      label: 'ثبت درخواست ابطال',
      icon: 'refresh',
      variant: 'ghost',
      visible: (row) => requestAction(row) === 'revoke',
      ariaLabel: (row) => `ثبت درخواست ابطال برای ${row.trackingCode ?? ''}`,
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
      .list({ ...query.filters, type: 'ISSUANCE', status: revocationStatuses }, query.page, query.pageSize)
      .pipe(map((page) => ({ rows: page.items ?? [], total: page.total ?? 0 })));

  setDate(key: 'registeredFrom' | 'registeredTo', value: unknown): void {
    this.setFilter(key, pickedDay(value));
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
    this.draft.set({ ...emptyFilters });
    this.applied.set({ ...emptyFilters });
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
      next: (result) => {
        this.working.set(false);
        this.asking.set(null);
        this.done.set(outcomeText(result, row));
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

  changed(): void {
    this.grid()?.reload();
  }
}
