import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePickerComponent, FormFieldComponent, InputComponent } from '@sbui/forms';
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
  CancelResult,
  RequestStatus,
  RequestSummary,
  emptyFilters,
  filterError,
} from '../../../api/agency-requests.api';
import { RequestDetailsDialog } from '../details/request-details.dialog';
import { actionTexts, requestAction } from '../details/request-details.model';
import { RegisterRequestDialog } from '../register/register-request.dialog';
import { gridLabels, requestColumns } from '../requests.page';

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل آژانس' }, { label: 'ثبت درخواست صدور ضمانت‌نامه' }];

/**
 * The page's rows: every status but «در انتظار بررسی درخواست ابطال ضمانت‌نامه». A request waiting for its revocation
 * is followed through that revocation, on «ثبت درخواست ابطال» (D66).
 */
export const issuanceStatuses: readonly RequestStatus[] = [
  'REGISTERED_AT_AGENCY',
  'PENDING_BRANCH_REVIEW',
  'UNDER_ACTION',
  'ISSUED',
  'REJECTED',
  'CANCELLED',
  'REVOKED',
];

/** The SRS question before «تایید و ارسال» of a revocation (UC-AZS-11, step 4). */
export function revocationQuestion(row: RequestSummary): string {
  return `آیا از ثبت درخواست ابطال ضمانت‌نامه به شماره ${row.trackingCode ?? ''} اطمینان دارید؟ پس از تایید، درخواست برای شعبهٔ مربوطه ارسال خواهد شد.`;
}

/** What happened, as the agency should read it. */
export function outcomeText(result: CancelResult, row: RequestSummary): string {
  return result.outcome === 'CANCELLED'
    ? `درخواست ${row.trackingCode ?? ''} لغو شد و پیامک آن برای مشتری ارسال شد.`
    : `درخواست ابطال ${row.trackingCode ?? ''} ثبت شد و در انتظار بررسی شعبه است.`;
}

/** The confirmation before the agency's action on a row: the SRS question for a revocation. */
export interface AskedAction {
  readonly row: RequestSummary;
  readonly action: 'cancel' | 'revoke';
}

/**
 * «ثبت درخواست صدور ضمانت‌نامه» (SRS UC-AZS-8, UC-AZS-11): the agency's issuance requests. «ثبت درخواست جدید» opens the
 * registration form. Each row has the agency's one action (D66): «ثبت درخواست انصراف» until a branch user takes the
 * request, «ثبت درخواست ابطال» once one is working on it or it is issued; and «مشاهده جزئیات». The server decides
 * again under its row lock.
 */
@Component({
  selector: 'app-issuance-page',
  standalone: true,
  imports: [AlertComponent, ConfirmDialogComponent, DatePickerComponent, FormFieldComponent, FormsModule, InputComponent, MyGridComponent, PageHeaderComponent, RegisterRequestDialog, RequestDetailsDialog],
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
  readonly rowId = (row: RequestSummary): string => row.id ?? '';

  readonly draft = signal<AgencyRequestFilters>({ ...emptyFilters });
  readonly applied = signal<AgencyRequestFilters>({ ...emptyFilters });
  readonly filterProblem = signal('');
  readonly registerOpen = signal(false);
  readonly detailsId = signal<string | null>(null);
  /** The row and action waiting for confirmation. */
  readonly asking = signal<AskedAction | null>(null);
  readonly confirmTitle = computed(() => {
    const asked = this.asking();
    return asked ? actionTexts[asked.action].title : '';
  });
  readonly question = computed(() => {
    const asked = this.asking();
    if (!asked) return '';
    return asked.action === 'revoke' ? revocationQuestion(asked.row) : actionTexts.cancel.description;
  });
  readonly confirmLabel = computed(() => (this.asking()?.action === 'revoke' ? 'تایید و ارسال' : actionTexts.cancel.confirm));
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
      handler: (row) => this.ask(row, 'cancel'),
    },
    {
      id: 'revoke',
      label: actionTexts.revoke.button,
      icon: 'refresh',
      variant: 'ghost',
      visible: (row) => requestAction(row) === 'revoke',
      ariaLabel: (row) => `${actionTexts.revoke.button} برای ${row.trackingCode ?? ''}`,
      handler: (row) => this.ask(row, 'revoke'),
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
      .list({ ...query.filters, type: 'ISSUANCE', status: issuanceStatuses }, query.page, query.pageSize)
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

  ask(row: RequestSummary, action: 'cancel' | 'revoke'): void {
    this.done.set('');
    this.problem.set('');
    this.asking.set({ row, action });
  }

  /** «خیر»: nothing happens. */
  dismiss(): void {
    if (!this.working()) this.asking.set(null);
  }

  /** «تایید و ارسال» / «ثبت درخواست انصراف». */
  confirm(): void {
    const asked = this.asking();
    if (!asked?.row.id || this.working()) return;
    const { row } = asked;
    this.working.set(true);
    this.details.cancel(asked.row.id).subscribe({
      next: (result) => {
        this.working.set(false);
        this.asking.set(null);
        this.done.set(outcomeText(result, row));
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

  /** A request was registered, cancelled or revoked in a dialog: show the current state in the list. */
  changed(): void {
    this.grid()?.reload();
  }
}
