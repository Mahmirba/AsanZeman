import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridColumn, MyGridDataSource, MyGridRowAction } from '@sbui/patterns';
import { map } from 'rxjs';
import { RequestSummary } from '../../../api/agency-requests.api';
import { CustomerRequestsApi } from '../../../api/customer-requests.api';
import { formatRials } from '@asanzeman/shared/amount';
import { gridLabels } from '../../requests/requests.page';
import { CustomerRequestDialog } from './customer-request.dialog';

export const customerColumns: readonly MyGridColumn<RequestSummary>[] = [
  { id: 'trackingCode', header: 'کد رهگیری', value: (row) => row.trackingCode ?? '', width: '13rem' },
  { id: 'type', header: 'نوع', value: (row) => row.typeLabel ?? '', width: '10rem' },
  { id: 'status', header: 'وضعیت', value: (row) => row.statusLabel ?? '', width: '11rem' },
  { id: 'amount', header: 'مبلغ (ریال)', value: (row) => formatRials(row.amount), align: 'end', width: '11rem' },
  { id: 'branch', header: 'شعبه', value: (row) => row.branchName ?? row.branchCode ?? '', width: '9rem' },
  { id: 'agency', header: 'آژانس', value: (row) => row.agencyName ?? '', width: '10rem' },
  { id: 'dueDate', header: 'تاریخ سررسید', value: (row) => row.dueDate ?? '', width: '9rem' },
  { id: 'registeredAt', header: 'تاریخ ثبت', value: (row) => (row.registeredAtJalali ?? '').split(' ')[0], width: '9rem' },
];

export const customerBreadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل مشتری' }, { label: 'درخواست‌های من' }];

export const customerGridLabels = {
  ...gridLabels,
  emptyDescription: 'هنوز درخواستی برای شما ثبت نشده است.',
  paginationAriaLabel: 'صفحه‌بندی درخواست‌ها',
};

/** The requests the agencies made for the signed-in customer. The contract has no paging, so the list pages on screen. */
@Component({
  selector: 'app-customer-requests-page',
  standalone: true,
  imports: [MyGridComponent, PageHeaderComponent, CustomerRequestDialog],
  templateUrl: './customer-requests.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerRequestsPage {
  private readonly api = inject(CustomerRequestsApi);

  readonly grid = viewChild(MyGridComponent);

  readonly columns = customerColumns;
  readonly labels = customerGridLabels;
  readonly breadcrumbs = customerBreadcrumbs;
  readonly rowId = (row: RequestSummary): string => row.id ?? '';
  /** The request shown in the dialog; null while it is closed. */
  readonly detailsId = signal<string | null>(null);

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

  readonly dataSource: MyGridDataSource<RequestSummary, Record<string, never>> = (query) =>
    this.api.list().pipe(
      map((rows) => {
        const start = (Math.max(1, query.page) - 1) * query.pageSize;
        return { rows: rows.slice(start, start + query.pageSize), total: rows.length };
      }),
    );

  closeDetails(): void {
    this.detailsId.set(null);
  }

  /** An inquiry run rejected the request: show its new status in the list. */
  changed(): void {
    this.grid()?.reload();
  }
}
