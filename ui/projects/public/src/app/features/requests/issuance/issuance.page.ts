import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePickerComponent, FormFieldComponent, InputComponent, MultiselectComponent } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridDataSource, MyGridRowAction, MyGridToolbarAction } from '@sbui/patterns';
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
  statusOptions,
  statusesWithin,
} from '../../../api/agency-requests.api';
import { RequestDetailsDialog } from '../details/request-details.dialog';
import { actionTexts, requestAction } from '../details/request-details.model';
import { RegisterRequestDialog } from '../register/register-request.dialog';
import { gridLabels, requestColumns } from '../requests.page';

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل آژانس' }, { label: 'ثبت درخواست صدور ضمانت‌نامه' }];

/**
 * The page's rows: every status but «در انتظار بررسی درخواست ابطال ضمانت‌نامه» (D66) and «لغو شده» (D69). A guarantee
 * waiting for its revocation is followed on «ثبت درخواست ابطال»; a withdrawn request is in «پیگیری درخواست‌ها».
 */
export const issuanceStatuses: readonly RequestStatus[] = [
  'REGISTERED_AT_AGENCY',
  'PENDING_BRANCH_REVIEW',
  'UNDER_ACTION',
  'ISSUED',
  'REJECTED',
  'REVOKED',
];

/**
 * «ثبت درخواست صدور ضمانت‌نامه» (SRS UC-AZS-8): the agency's issuance requests. «ثبت درخواست جدید» opens the
 * registration form. Each row has «ثبت درخواست انصراف» until a branch user takes the request (D66), and «مشاهده جزئیات».
 * A revocation is asked for on «ثبت درخواست ابطال» (D69). The server decides again under its row lock.
 */
@Component({
  selector: 'app-issuance-page',
  standalone: true,
  imports: [AlertComponent, ConfirmDialogComponent, DatePickerComponent, FormFieldComponent, FormsModule, InputComponent, MultiselectComponent, MyGridComponent, PageHeaderComponent, RegisterRequestDialog, RequestDetailsDialog],
  templateUrl: './issuance.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IssuancePage {
  private readonly list = inject(AgencyRequestsApi);
  private readonly details = inject(AgencyRequestDetailsApi);

  readonly grid = viewChild(MyGridComponent);
  readonly columns = requestColumns.filter((c) => c.id !== 'type');
  readonly labels = { ...gridLabels, emptyDescription: 'هنوز درخواست صدوری برای این آژانس ثبت نشده است.' };
  readonly breadcrumbs = breadcrumbs;
  /** The status search (D70): one or more of the page's statuses. */
  readonly statusOptions = statusOptions(issuanceStatuses);
  readonly rowId = (row: RequestSummary): string => row.id ?? '';

  readonly draft = signal<AgencyRequestFilters>({ ...emptyFilters, status: [] });
  readonly applied = signal<AgencyRequestFilters>({ ...emptyFilters, status: [] });
  readonly filterProblem = signal('');
  readonly registerOpen = signal(false);
  readonly detailsId = signal<string | null>(null);
  /** The request waiting for the withdrawal's confirmation. */
  readonly asking = signal<RequestSummary | null>(null);
  readonly cancelTexts = actionTexts.cancel;
  readonly working = signal(false);
  readonly done = signal('');
  readonly problem = signal('');

  readonly toolbarActions: readonly MyGridToolbarAction[] = [
    { id: 'register', label: 'ثبت درخواست جدید', icon: 'plus', variant: 'primary', handler: () => this.registerOpen.set(true) },
  ];

  readonly rowActions: readonly MyGridRowAction<RequestSummary>[] = [
    {
      id: 'cancel',
      label: actionTexts.cancel.button,
      icon: 'x',
      variant: 'ghost',
      visible: (row) => requestAction(row) === 'cancel',
      ariaLabel: (row) => `${actionTexts.cancel.button} برای ${row.trackingCode ?? ''}`,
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
      .list({ ...query.filters, type: 'ISSUANCE', status: statusesWithin(issuanceStatuses, query.filters.status) }, query.page, query.pageSize)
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

  /** «ثبت درخواست انصراف». */
  confirm(): void {
    const row = this.asking();
    if (!row?.id || this.working()) return;
    this.working.set(true);
    this.details.cancel(row.id).subscribe({
      next: () => {
        this.working.set(false);
        this.asking.set(null);
        this.done.set(`درخواست ${row.trackingCode ?? ''} لغو شد و پیامک آن برای مشتری ارسال شد.`);
        this.grid()?.reload();
      },
      error: (error: unknown) => {
        this.working.set(false);
        this.asking.set(null);
        this.problem.set(problemDetail(error) ?? 'ثبت درخواست ممکن نشد. بعداً دوباره تلاش کنید.');
        this.grid()?.reload();
      },
    });
  }

  closeRegister(): void {
    this.registerOpen.set(false);
  }

  closeDetails(): void {
    this.detailsId.set(null);
  }

  showRequest(id: string): void {
    this.detailsId.set(id);
  }

  /** A request was registered or withdrawn in a dialog: show the current state in the list. */
  changed(): void {
    this.grid()?.reload();
  }
}
