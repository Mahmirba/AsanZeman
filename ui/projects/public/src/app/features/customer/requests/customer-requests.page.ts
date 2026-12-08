import { ChangeDetectionStrategy, Component, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePickerComponent, FormFieldComponent, InputComponent, MultiselectComponent, type MultiselectOption } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridColumn, MyGridDataSource, MyGridRowAction } from '@sbui/patterns';
import { map, tap } from 'rxjs';
import { RequestSummary } from '../../../api/agency-requests.api';
import { CustomerRequestsApi } from '../../../api/customer-requests.api';
import { formatRials } from '@asanzeman/shared/amount';
import { pickedDay } from '@asanzeman/shared/day';
import { isoToJalali, normalizeDigits } from '@asanzeman/shared/jalali';
import { gridLabels } from '../../requests/requests.page';
import { CustomerDialogMode, CustomerRequestDialog } from './customer-request.dialog';

export const customerColumns: readonly MyGridColumn<RequestSummary>[] = [
  { id: 'trackingCode', header: 'کد رهگیری', value: (row) => row.trackingCode ?? '', width: '13rem' },
  { id: 'type', header: 'نوع', value: (row) => row.typeLabel ?? '', width: '10rem' },
  { id: 'status', header: 'وضعیت', value: (row) => row.statusLabel ?? '', width: '11rem' },
  { id: 'amount', header: 'مبلغ (ریال)', value: (row) => formatRials(row.amount), align: 'end', width: '11rem' },
  { id: 'branch', header: 'نام و کد شعبه', value: (row) => (row.branchName ? `${row.branchName} (${row.branchCode ?? ''})` : (row.branchCode ?? '')), width: '11rem' },
  { id: 'agency', header: 'آژانس', value: (row) => row.agencyName ?? '', width: '10rem' },
  { id: 'dueDate', header: 'تاریخ سررسید', value: (row) => row.dueDate ?? '', width: '9rem' },
  { id: 'registeredAt', header: 'تاریخ و زمان ثبت', value: (row) => row.registeredAtJalali ?? '', width: '11rem' },
];

export const customerBreadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل مشتری' }, { label: 'تکمیل / پیگیری درخواست' }];

export const customerGridLabels = {
  ...gridLabels,
  emptyDescription: 'هنوز درخواستی برای شما ثبت نشده است.',
  paginationAriaLabel: 'صفحه‌بندی درخواست‌ها',
};

/** The statuses the search offers (UC-AZS-9, alternative flow 13), with the ones still in progress. */
export const customerStatusOptions: readonly MultiselectOption[] = [
  { label: 'ثبت درخواست در پنل آژانس', value: 'REGISTERED_AT_AGENCY' },
  { label: 'در انتظار بررسی شعبه', value: 'PENDING_BRANCH_REVIEW' },
  { label: 'در حال بررسی', value: 'UNDER_REVIEW' },
  { label: 'در حال اقدام', value: 'UNDER_ACTION' },
  { label: 'صادر شده', value: 'ISSUED' },
  { label: 'در انتظار بررسی درخواست ابطال ضمانت‌نامه', value: 'REVOCATION_PENDING' },
  { label: 'رد درخواست', value: 'REJECTED' },
  { label: 'ابطال شده', value: 'REVOKED' },
  { label: 'لغو شده', value: 'CANCELLED' },
];

export interface CustomerFilters extends Record<string, unknown> {
  status: readonly string[];
  trackingCode: string;
  registeredFrom: string;
  registeredTo: string;
}

export const emptyCustomerFilters: CustomerFilters = { status: [], trackingCode: '', registeredFrom: '', registeredTo: '' };

/** The rows the filters keep. The contract gives every request at once, so the search runs on screen. */
export function filterRows(rows: readonly RequestSummary[], f: CustomerFilters): RequestSummary[] {
  const tracking = normalizeDigits(f.trackingCode.trim());
  const from = isoToJalali(pickedDay(f.registeredFrom));
  const to = isoToJalali(pickedDay(f.registeredTo));
  return rows.filter((row) => {
    const day = (row.registeredAtJalali ?? '').slice(0, 10);
    return (
      (!f.status.length || f.status.includes(row.status ?? '')) &&
      (!tracking || (row.trackingCode ?? '').includes(tracking)) &&
      (!from || day >= from) &&
      (!to || day <= to)
    );
  });
}

/** «ادامه عملیات» only while the request waits for the customer (UC-AZS-9, step 2 note). */
export function canContinue(row: RequestSummary): boolean {
  return row.type === 'ISSUANCE' && row.status === 'REGISTERED_AT_AGENCY';
}

/**
 * «تکمیل / پیگیری درخواست صدور ضمانت‌نامه بازگشت از سفر» (SRS UC-AZS-9): the customer's name, customer number and
 * national code at the top; the requests agencies made for them, searchable; «ادامه عملیات» on a request that waits
 * for the customer, «مشاهدهٔ جزئیات» on every one.
 */
@Component({
  selector: 'app-customer-requests-page',
  standalone: true,
  imports: [FormsModule, DatePickerComponent, FormFieldComponent, InputComponent, MultiselectComponent, MyGridComponent, PageHeaderComponent, CustomerRequestDialog],
  templateUrl: './customer-requests.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerRequestsPage {
  private readonly api = inject(CustomerRequestsApi);

  readonly grid = viewChild(MyGridComponent);

  readonly columns = customerColumns;
  readonly labels = customerGridLabels;
  readonly breadcrumbs = customerBreadcrumbs;
  readonly statusOptions = customerStatusOptions;
  readonly rowId = (row: RequestSummary): string => row.id ?? '';
  /** The request shown in the dialog; null while it is closed. */
  readonly detailsId = signal<string | null>(null);
  readonly mode = signal<CustomerDialogMode>('view');
  /** The customer as the requests name them, for the top of the page. */
  readonly me = signal<RequestSummary | null>(null);
  readonly hasMe = computed(() => this.me() !== null);

  readonly draft = signal<CustomerFilters>({ ...emptyCustomerFilters });
  readonly applied = signal<CustomerFilters>({ ...emptyCustomerFilters });
  readonly filterProblem = signal('');

  readonly rowActions: readonly MyGridRowAction<RequestSummary>[] = [
    {
      id: 'continue',
      label: 'ادامه عملیات',
      icon: 'chevron-left',
      variant: 'primary',
      disabled: (row) => !canContinue(row),
      ariaLabel: (row) => `ادامه عملیات درخواست ${row.trackingCode ?? ''}`,
      handler: (row) => this.show(row, 'continue'),
    },
    {
      id: 'view',
      label: 'مشاهده جزئیات',
      icon: 'eye',
      variant: 'ghost',
      ariaLabel: (row) => `مشاهده جزئیات درخواست ${row.trackingCode ?? ''}`,
      handler: (row) => this.show(row, 'view'),
    },
  ];

  readonly dataSource: MyGridDataSource<RequestSummary, CustomerFilters> = (query) =>
    this.api.list().pipe(
      tap((rows) => this.me.set(rows[0] ?? null)),
      map((rows) => {
        const kept = filterRows(rows, query.filters);
        const start = (Math.max(1, query.page) - 1) * query.pageSize;
        return { rows: kept.slice(start, start + query.pageSize), total: kept.length };
      }),
    );

  show(row: RequestSummary, mode: CustomerDialogMode): void {
    if (mode === 'continue' && !canContinue(row)) return;
    this.mode.set(mode);
    this.detailsId.set(row.id ?? null);
  }

  setDate(key: 'registeredFrom' | 'registeredTo', value: unknown): void {
    this.setFilter(key, pickedDay(value));
  }

  setFilter<K extends keyof CustomerFilters>(key: K, value: CustomerFilters[K] | null | undefined): void {
    this.draft.update((draft) => ({ ...draft, [key]: value ?? (Array.isArray(draft[key]) ? [] : '') }));
  }

  apply(): void {
    const from = pickedDay(this.draft().registeredFrom);
    const to = pickedDay(this.draft().registeredTo);
    const problem = from && to && from > to ? 'تاریخ شروع نباید بعد از تاریخ پایان باشد.' : '';
    this.filterProblem.set(problem);
    if (!problem) this.applied.set({ ...this.draft() });
  }

  reset(): void {
    this.filterProblem.set('');
    this.draft.set({ ...emptyCustomerFilters });
    this.applied.set({ ...emptyCustomerFilters });
  }

  closeDetails(): void {
    this.detailsId.set(null);
  }

  /** An inquiry run rejected the request, or it went to the branch: show its new status in the list. */
  changed(): void {
    this.grid()?.reload();
  }
}
