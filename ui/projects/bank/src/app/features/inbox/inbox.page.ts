import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePickerComponent, FormFieldComponent, InputComponent, SelectComponent, type SelectOption } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridColumn, MyGridCsvExportSettings, MyGridDataSource, MyGridRowAction } from '@sbui/patterns';
import { map } from 'rxjs';
import { formatRials } from '@asanzeman/shared/amount';
import { pickedDay } from '@asanzeman/shared/day';
import { FileSaver } from '@asanzeman/shared/download';
import { BranchFilters, BranchRequest, BranchRequestsApi, branchFilterError, emptyBranchFilters } from '../../api/branch-requests.api';
import { gridLabels } from '../grid-labels';
import { ReviewDialog } from '../review/review.dialog';

export const inboxColumns: readonly MyGridColumn<BranchRequest>[] = [
  { id: 'trackingCode', header: 'کد رهگیری', value: (row) => row.request?.trackingCode ?? '', width: '13rem' },
  { id: 'type', header: 'نوع', value: (row) => row.request?.typeLabel ?? '', width: '9rem' },
  { id: 'status', header: 'وضعیت', value: (row) => row.request?.statusLabel ?? '', width: '11rem' },
  { id: 'lockedBy', header: 'در اختیار', value: (row) => row.lockedBy ?? '', width: '10rem' },
  { id: 'customerName', header: 'نام مشتری', value: (row) => row.request?.customerName ?? '' },
  { id: 'customerCode', header: 'کد ملی', value: (row) => row.request?.customerCode ?? '', width: '9rem' },
  { id: 'amount', header: 'مبلغ (ریال)', value: (row) => formatRials(row.request?.amount), align: 'end', width: '11rem' },
  { id: 'agency', header: 'آژانس', value: (row) => row.request?.agencyName ?? '', width: '10rem' },
  { id: 'branch', header: 'شعبه', value: (row) => row.request?.branchName ?? row.request?.branchCode ?? '', width: '9rem' },
  { id: 'registeredAt', header: 'تاریخ ثبت', value: (row) => (row.request?.registeredAtJalali ?? '').split(' ')[0], width: '9rem' },
];

/** The statuses a search can pick; no status is the inbox (waiting, in review, in action). */
export const statusOptions: readonly SelectOption<string>[] = [
  { label: 'در انتظار بررسی شعبه', value: 'PENDING_BRANCH_REVIEW' },
  { label: 'در حال بررسی', value: 'UNDER_REVIEW' },
  { label: 'در حال اقدام', value: 'UNDER_ACTION' },
  { label: 'ضمانت‌نامه صادر شده', value: 'ISSUED' },
  { label: 'رد شده', value: 'REJECTED' },
  { label: 'لغو شده', value: 'CANCELLED' },
  { label: 'ابطال شده', value: 'REVOKED' },
  { label: 'تکمیل شده', value: 'COMPLETED' },
  { label: 'ثبت درخواست در پنل آژانس', value: 'REGISTERED_AT_AGENCY' },
];

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل بانک' }, { label: 'کارتابل شعبه' }];

/**
 * The branch's inbox and search (4.4): without a status it lists what waits for the branch, in review or in action;
 * a status or the other filters search every request the user may see. A row opens in the review dialog.
 */
@Component({
  selector: 'app-inbox-page',
  standalone: true,
  imports: [FormsModule, MyGridComponent, PageHeaderComponent, FormFieldComponent, InputComponent, SelectComponent, DatePickerComponent, ReviewDialog],
  templateUrl: './inbox.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InboxPage {
  private readonly api = inject(BranchRequestsApi);
  private readonly files = inject(FileSaver);

  readonly grid = viewChild(MyGridComponent);
  readonly columns = inboxColumns;
  readonly labels = gridLabels('درخواست‌ها', 'درخواستی در کارتابل شعبه نیست.');
  readonly statusOptions = statusOptions;
  readonly breadcrumbs = breadcrumbs;
  readonly rowId = (row: BranchRequest): string => row.request?.id ?? '';

  readonly rowActions: readonly MyGridRowAction<BranchRequest>[] = [
    {
      id: 'view',
      label: 'مشاهده',
      icon: 'eye',
      variant: 'ghost',
      ariaLabel: (row) => `مشاهدهٔ درخواست ${row.request?.trackingCode ?? ''}`,
      handler: (row) => this.reviewId.set(row.request?.id ?? null),
    },
  ];

  readonly draft = signal<BranchFilters>({ ...emptyBranchFilters });
  readonly applied = signal<BranchFilters>({ ...emptyBranchFilters });
  readonly filterProblem = signal('');
  readonly exportProblem = signal('');
  readonly exporting = signal(false);
  /** The request open in the review dialog; null while it is closed. */
  readonly reviewId = signal<string | null>(null);

  readonly dataSource: MyGridDataSource<BranchRequest, BranchFilters> = (query) =>
    this.api.list(query.filters, query.page, query.pageSize).pipe(map((page) => ({ rows: page.items ?? [], total: page.total ?? 0 })));

  readonly csvExport: MyGridCsvExportSettings<BranchRequest, BranchFilters> = {
    enabled: true,
    fileName: 'گزارش-درخواست‌ها.csv',
    handler: ({ query, fileName }) => this.exportFile(query.filters, fileName),
  };

  setDate(key: 'registeredFrom' | 'registeredTo', value: unknown): void {
    this.setFilter(key, pickedDay(value));
  }

  setFilter<K extends keyof BranchFilters>(key: K, value: BranchFilters[K] | null | undefined): void {
    this.draft.update((draft) => ({ ...draft, [key]: value ?? '' }));
  }

  apply(): void {
    const problem = branchFilterError(this.draft());
    this.filterProblem.set(problem ?? '');
    if (!problem) this.applied.set({ ...this.draft() });
  }

  reset(): void {
    this.filterProblem.set('');
    this.draft.set({ ...emptyBranchFilters });
    this.applied.set({ ...emptyBranchFilters });
  }

  closeReview(): void {
    this.reviewId.set(null);
  }

  /** A step was taken in the dialog: show the inbox as it is now. */
  changed(): void {
    this.grid()?.reload();
  }

  private exportFile(filters: BranchFilters, fileName: string): void {
    if (this.exporting()) return;
    this.exportProblem.set('');
    this.exporting.set(true);
    this.api.exportCsv(filters).subscribe({
      next: (blob) => {
        this.files.save(blob, fileName);
        this.exporting.set(false);
      },
      error: (error: unknown) => {
        this.exportProblem.set(
          error instanceof HttpErrorResponse && error.status === 400
            ? 'فیلترها معتبر نیستند؛ آن‌ها را اصلاح کنید.'
            : 'دریافت فایل ممکن نشد. بعداً دوباره تلاش کنید.',
        );
        this.exporting.set(false);
      },
    });
  }
}
