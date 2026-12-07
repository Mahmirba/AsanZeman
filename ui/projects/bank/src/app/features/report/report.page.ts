import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePickerComponent, FormFieldComponent, InputComponent, MultiselectComponent, type MultiselectOption } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridCsvExportSettings, MyGridRowAction } from '@sbui/patterns';
import type { BranchFilters, BranchRequest } from '../../api/branch-requests.api';
import { gridLabels } from '../grid-labels';
import { RequestList } from '../request-list';
import { reportColumns, reportStatuses, typeOptions } from '../requests.model';
import { ReviewDialog } from '../review/review.dialog';

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل بانک' }, { label: 'گزارش درخواست‌ها' }];

/**
 * The report of issuance and revocation requests (SRS UC-AZS-14): every request the user may see, in every status
 * unless one is picked, filtered by type, customer, tracking code, name, agency and registration dates; «گزارش اکسل»
 * downloads the same search as a CSV file (D42). A branch user sees their own branch's requests, an admin every branch's.
 */
@Component({
  selector: 'app-report-page',
  standalone: true,
  imports: [FormsModule, MyGridComponent, PageHeaderComponent, FormFieldComponent, InputComponent, MultiselectComponent, DatePickerComponent, ReviewDialog],
  templateUrl: './report.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportPage extends RequestList {
  readonly grid = viewChild(MyGridComponent);
  readonly columns = reportColumns;
  readonly labels = { ...gridLabels('درخواست‌ها', 'درخواستی با این فیلترها پیدا نشد.'), export: 'گزارش اکسل (CSV)' };
  readonly breadcrumbs = breadcrumbs;
  readonly statusOptions = reportStatuses;
  readonly typeOptions = typeOptions;
  readonly agencyOptions = signal<readonly MultiselectOption[]>([]);

  readonly rowActions: readonly MyGridRowAction<BranchRequest>[] = [
    {
      id: 'view',
      label: 'مشاهدهٔ جزئیات',
      icon: 'eye',
      variant: 'ghost',
      ariaLabel: (row) => `مشاهدهٔ جزئیات درخواست ${row.request?.trackingCode ?? ''}`,
      handler: (row) => this.open(row),
    },
  ];

  readonly csvExport: MyGridCsvExportSettings<BranchRequest, BranchFilters> = {
    enabled: true,
    fileName: 'گزارش-درخواست‌ها.csv',
    handler: ({ query, fileName }) => this.exportFile(query.filters, fileName),
  };

  constructor() {
    super();
    this.api.agencies().subscribe({
      next: (agencies) => this.agencyOptions.set(agencies.map((a) => ({ value: a.code, label: `${a.name} (${a.code})` }))),
      error: () => this.agencyOptions.set([]),
    });
  }

  /** No status picked is every status, not the inbox: a report lists finished requests too. */
  protected fixed(filters: BranchFilters): BranchFilters {
    return filters.status.length ? filters : { ...filters, status: reportStatuses.map((s) => s.value) };
  }
}
