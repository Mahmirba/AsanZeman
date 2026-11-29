import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { MyGridComponent, SearchFilterComponent } from '@sbui/patterns';
import type { MyGridColumn, MyGridCsvExportSettings, MyGridDataSource, MyGridLabels, MyGridRowAction, MyGridToolbarAction } from '@sbui/patterns';
import type { SearchFilterField } from '@sbui/patterns';
import { map } from 'rxjs';
import {
  AgencyRequestFilters,
  AgencyRequestsApi,
  RequestSummary,
  emptyFilters,
  filterError,
} from '../../api/agency-requests.api';
import { FileSaver } from '../../shared/download';

const rials = new Intl.NumberFormat('fa-IR');

export const requestColumns: readonly MyGridColumn<RequestSummary>[] = [
  { id: 'trackingCode', header: 'کد رهگیری', value: (row) => row.trackingCode ?? '', width: '13rem' },
  { id: 'type', header: 'نوع', value: (row) => row.typeLabel ?? '', width: '9rem' },
  { id: 'status', header: 'وضعیت', value: (row) => row.statusLabel ?? '', width: '11rem' },
  { id: 'customerName', header: 'نام مشتری', value: (row) => row.customerName ?? '' },
  { id: 'customerCode', header: 'کد ملی', value: (row) => row.customerCode ?? '', width: '9rem' },
  {
    id: 'amount',
    header: 'مبلغ (ریال)',
    value: (row) => (row.amount === undefined ? '' : rials.format(row.amount)),
    align: 'end',
    width: '11rem',
  },
  { id: 'branch', header: 'شعبه', value: (row) => row.branchName ?? row.branchCode ?? '', width: '9rem' },
  { id: 'dueDate', header: 'تاریخ سررسید', value: (row) => row.dueDate ?? '', width: '9rem' },
  { id: 'registeredAt', header: 'تاریخ ثبت', value: (row) => row.registeredAtJalali ?? '', width: '11rem' },
];

export const filterFields: readonly SearchFilterField<AgencyRequestFilters>[] = [
  { kind: 'text', id: 'nationalCode', label: 'کد ملی مشتری' },
  { kind: 'text', id: 'customerNumber', label: 'شمارهٔ مشتری' },
  { kind: 'text', id: 'trackingCode', label: 'کد رهگیری' },
  {
    kind: 'select',
    id: 'type',
    label: 'نوع درخواست',
    placeholder: 'همه',
    clearable: true,
    emptyValue: '',
    options: [
      { label: 'صدور', value: 'ISSUANCE' },
      { label: 'ابطال', value: 'REVOCATION' },
    ],
  },
  { kind: 'text', id: 'registeredFrom', label: 'ثبت از تاریخ', placeholder: '۱۴۰۵/۰۹/۰۱' },
  { kind: 'text', id: 'registeredTo', label: 'ثبت تا تاریخ', placeholder: '۱۴۰۵/۰۹/۳۰' },
];

export const gridLabels: Partial<MyGridLabels> = {
  searchPlaceholder: 'جستجو در نام مشتری',
  searchAriaLabel: 'جستجو در نام مشتری',
  clearSearchAriaLabel: 'پاک کردن جستجو',
  export: 'خروجی CSV',
  emptyTitle: 'درخواستی پیدا نشد',
  emptyDescription: 'هنوز درخواستی برای این آژانس ثبت نشده است.',
  filteredEmptyDescription: 'جستجو یا فیلترها را تغییر دهید.',
  errorTitle: 'دریافت درخواست‌ها ممکن نشد',
  errorDescription: 'بعداً دوباره تلاش کنید.',
  retryLoad: 'بارگذاری دوباره',
  loadingMessage: 'در حال دریافت درخواست‌ها',
  paginationAriaLabel: 'صفحه‌بندی درخواست‌ها',
  previousPageAriaLabel: 'صفحه قبل',
  nextPageAriaLabel: 'صفحه بعد',
  pageAriaLabel: (page: number) => `رفتن به صفحه ${page}`,
  pageSizeLabel: 'تعداد ردیف',
  pageSizeAriaLabel: 'تعداد ردیف در صفحه',
};

/** The agency's tracking list (SRS UC-AZS-13): search, filters, paging and the server-built CSV. */
@Component({
  selector: 'app-requests-page',
  standalone: true,
  imports: [MyGridComponent, SearchFilterComponent],
  templateUrl: './requests.page.html',
  styles: ['.requests__problem { color: var(--sbui-text-danger); margin-block: 0.5rem; } .requests__note { margin-block: 0.5rem; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestsPage {
  private readonly api = inject(AgencyRequestsApi);
  private readonly files = inject(FileSaver);
  private readonly router = inject(Router);

  readonly columns = requestColumns;
  readonly fields = filterFields;
  readonly labels = gridLabels;
  readonly rowId = (row: RequestSummary): string => row.id ?? '';
  readonly rowActions: readonly MyGridRowAction<RequestSummary>[] = [
    {
      id: 'view',
      label: 'مشاهده',
      icon: 'eye',
      variant: 'ghost',
      ariaLabel: (row) => `مشاهده درخواست ${row.trackingCode ?? ''}`,
      handler: (row) => void this.router.navigateByUrl('/requests/' + row.id),
    },
  ];
  readonly toolbarActions: readonly MyGridToolbarAction[] = [
    { id: 'register', label: 'ثبت درخواست جدید', icon: 'plus', variant: 'primary', handler: () => void this.router.navigateByUrl('/requests/new') },
  ];

  /** What the user is typing, and what the grid is actually showing. */
  readonly draft = signal<AgencyRequestFilters>({ ...emptyFilters });
  readonly applied = signal<AgencyRequestFilters>({ ...emptyFilters });
  readonly filterProblem = signal('');
  readonly exportProblem = signal('');
  readonly exporting = signal(false);

  readonly dataSource: MyGridDataSource<RequestSummary, AgencyRequestFilters> = (query) =>
    this.api
      .list(query.filters, query.page, query.pageSize)
      .pipe(map((page) => ({ rows: page.items ?? [], total: page.total ?? 0 })));

  readonly csvExport: MyGridCsvExportSettings<RequestSummary, AgencyRequestFilters> = {
    enabled: true,
    fileName: 'requests.csv',
    handler: ({ query, fileName }) => this.exportCsv(query.filters, fileName),
  };

  /** The search box is the customer-name filter. */
  setName(name: string): void {
    this.draft.update((draft) => ({ ...draft, name }));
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

  private exportCsv(filters: AgencyRequestFilters, fileName: string): void {
    if (this.exporting()) return;
    this.exportProblem.set('');
    this.exporting.set(true);
    this.api.exportCsv(filters).subscribe({
      next: (blob) => {
        this.files.save(blob, fileName);
        this.exporting.set(false);
      },
      error: (error: unknown) => {
        this.exportProblem.set(exportErrorMessage(error));
        this.exporting.set(false);
      },
    });
  }
}

export function exportErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 400) return 'فیلترها معتبر نیستند؛ آن‌ها را اصلاح کنید.';
  return 'دریافت فایل ممکن نشد. بعداً دوباره تلاش کنید.';
}
