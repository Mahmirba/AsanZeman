import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePickerComponent, FormFieldComponent, InputComponent, MultiselectComponent, SelectComponent, type SelectOption } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridColumn, MyGridCsvExportSettings, MyGridDataSource, MyGridLabels, MyGridRowAction } from '@sbui/patterns';
import { map } from 'rxjs';
import {
  AgencyRequestFilters,
  AgencyRequestsApi,
  RequestStatus,
  RequestSummary,
  allStatuses,
  emptyFilters,
  filterError,
  statusOptions,
} from '../../api/agency-requests.api';
import { formatRials } from '@asanzeman/shared/amount';
import { pickedDay } from '@asanzeman/shared/day';
import { FileSaver } from '@asanzeman/shared/download';
import { RequestDetailsDialog } from './details/request-details.dialog';


export const requestColumns: readonly MyGridColumn<RequestSummary>[] = [
  { id: 'trackingCode', header: 'کد رهگیری', value: (row) => row.trackingCode ?? '', width: '13rem' },
  { id: 'type', header: 'نوع', value: (row) => row.typeLabel ?? '', width: '9rem' },
  { id: 'status', header: 'وضعیت', value: (row) => row.statusLabel ?? '', width: '11rem' },
  { id: 'customerName', header: 'نام مشتری', value: (row) => row.customerName ?? '' },
  { id: 'customerCode', header: 'کد ملی', value: (row) => row.customerCode ?? '', width: '9rem' },
  {
    id: 'amount',
    header: 'مبلغ (ریال)',
    value: (row) => formatRials(row.amount),
    align: 'end',
    width: '11rem',
  },
  { id: 'branch', header: 'شعبه', value: (row) => row.branchName ?? row.branchCode ?? '', width: '9rem' },
  { id: 'dueDate', header: 'تاریخ سررسید', value: (row) => row.dueDate ?? '', width: '9rem' },
  { id: 'registeredAt', header: 'تاریخ ثبت', value: (row) => (row.registeredAtJalali ?? '').split(' ')[0], width: '9rem' },
  // what happened since (SRS UC-AZS-13): empty until it did
  { id: 'submittedAt', header: 'زمان تکمیل توسط مشتری', value: (row) => row.submittedAtJalali ?? '', width: '11rem' },
  { id: 'rejectedAt', header: 'زمان رد توسط شعبه', value: (row) => row.rejectedAtJalali ?? '', width: '11rem' },
  { id: 'rejectionReason', header: 'علت رد', value: (row) => row.rejectionReason ?? '', width: '12rem' },
  { id: 'rejectionComment', header: 'توضیحات رد', value: (row) => row.rejectionComment ?? '', width: '12rem' },
  { id: 'issuedAt', header: 'زمان صدور', value: (row) => row.issuedAtJalali ?? '', width: '11rem' },
  { id: 'revokedAt', header: 'زمان ابطال', value: (row) => row.revokedAtJalali ?? '', width: '11rem' },
  { id: 'lastInquiry', header: 'آخرین وضعیت استعلام', value: (row) => row.lastInquiryLabel ?? '', width: '11rem' },
  { id: 'mobile', header: 'موبایل مشتری', value: (row) => row.customerMobile ?? '', width: '9rem' },
];

export const typeOptions: readonly SelectOption<string>[] = [
  { label: 'صدور', value: 'ISSUANCE' },
  { label: 'ابطال', value: 'REVOCATION' },
];

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل آژانس' }, { label: 'پیگیری درخواست‌ها' }];

export const gridLabels: Partial<MyGridLabels> = {
  filtersTitle: 'فیلترها',
  applyFilters: 'اعمال فیلتر',
  resetFilters: 'پاک کردن فیلترها',
  reload: 'بارگذاری دوباره',
  searchPlaceholder: 'جستجو',
  searchAriaLabel: 'جستجو در درخواست‌ها',
  clearSearchAriaLabel: 'پاک کردن جستجو',
  search: 'جستجو',
  resetSearch: 'پاک کردن جستجو',
  selectedRows: (count: number) => `${count} ردیف انتخاب شده`,
  clearSelection: 'پاک کردن انتخاب',
  selectAllRowsAriaLabel: 'انتخاب همه ردیف‌های این صفحه',
  selectRowAriaLabel: 'انتخاب ردیف',
  export: 'خروجی فایل',
  exportSelected: 'خروجی ردیف‌های انتخاب‌شده',
  emptyTitle: 'درخواستی پیدا نشد',
  emptyDescription: 'هنوز درخواستی برای این آژانس ثبت نشده است.',
  filteredEmptyDescription: 'فیلترها را تغییر دهید یا پاک کنید.',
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
  rowActionsHeader: 'عملیات',
  rowActionsMenuAriaLabel: 'باز کردن منوی عملیات',
};

/** The agency's tracking list (SRS UC-AZS-13): filters, paging and the server-built file. Registration is on «ثبت درخواست صدور» (D66). */
@Component({
  selector: 'app-requests-page',
  standalone: true,
  imports: [
    FormsModule,
    MyGridComponent,
    PageHeaderComponent,
    FormFieldComponent,
    InputComponent,
    MultiselectComponent,
    SelectComponent,
    DatePickerComponent,
    RequestDetailsDialog,
  ],
  templateUrl: './requests.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RequestsPage {
  private readonly api = inject(AgencyRequestsApi);
  private readonly files = inject(FileSaver);

  readonly grid = viewChild(MyGridComponent);

  readonly columns = requestColumns;
  readonly labels = gridLabels;
  readonly typeOptions = typeOptions;
  /** The status search (D70): any of the nine statuses; none picked means all. */
  readonly statusOptions = statusOptions(allStatuses);
  readonly breadcrumbs = breadcrumbs;
  readonly rowId = (row: RequestSummary): string => row.id ?? '';

  readonly rowActions: readonly MyGridRowAction<RequestSummary>[] = [
    {
      id: 'view',
      label: 'مشاهده',
      icon: 'eye',
      variant: 'ghost',
      ariaLabel: (row) => `مشاهده درخواست ${row.trackingCode ?? ''}`,
      handler: (row) => this.detailsId.set(row.id ?? null),
    },
  ];

  /** What the user is typing, and what the grid is actually showing. */
  readonly draft = signal<AgencyRequestFilters>({ ...emptyFilters, status: [] });
  readonly applied = signal<AgencyRequestFilters>({ ...emptyFilters, status: [] });
  readonly filterProblem = signal('');
  readonly exportProblem = signal('');
  readonly exporting = signal(false);
  /** The request shown in the details dialog; null while it is closed. */
  readonly detailsId = signal<string | null>(null);

  readonly dataSource: MyGridDataSource<RequestSummary, AgencyRequestFilters> = (query) =>
    this.api
      .list(query.filters, query.page, query.pageSize)
      .pipe(map((page) => ({ rows: page.items ?? [], total: page.total ?? 0 })));

  readonly csvExport: MyGridCsvExportSettings<RequestSummary, AgencyRequestFilters> = {
    enabled: true,
    fileName: 'درخواست‌ها.csv',
    handler: ({ query, fileName }) => this.exportFile(query.filters, fileName),
  };

  /** A date picker changed: the day is stored as `yyyy-MM-dd`, or '' when the picker was cleared. */
  setDate(key: 'registeredFrom' | 'registeredTo', value: unknown): void {
    this.setFilter(key, pickedDay(value));
  }

  setStatuses(value: unknown): void {
    this.draft.update((draft) => ({ ...draft, status: Array.isArray(value) ? (value as RequestStatus[]) : [] }));
  }

  /** One filter field changed; the empty value of a cleared control is stored as ''. */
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

  closeDetails(): void {
    this.detailsId.set(null);
  }

  /** The details dialog switches to another request (a new revocation). */
  showRequest(id: string): void {
    this.detailsId.set(id);
  }

  /** A request was cancelled or revoked in its details: show the current state in the list. */
  registered(): void {
    this.grid()?.reload();
  }

  private exportFile(filters: AgencyRequestFilters, fileName: string): void {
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
