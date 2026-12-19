import { ChangeDetectionStrategy, Component, inject, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { DatePickerComponent, FormFieldComponent, InputComponent, MultiselectComponent } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridRowAction } from '@sbui/patterns';
import type { BranchFilters, BranchRequest } from '../../api/branch-requests.api';
import { gridLabels } from '../grid-labels';
import { RequestList } from '../request-list';
import { queueColumns, queueFor } from '../requests.model';
import { ReviewDialog } from '../review/review.dialog';

/**
 * A review queue of the branch (SRS UC-AZS-10 for issuance, UC-AZS-12 for revocation; the route's data says which).
 * Without a status it lists what waits for the branch, in review or in action; a status or the other filters search the
 * queue's requests. A row opens the review dialog, which holds «اقدام» and the steps after it.
 */
@Component({
  selector: 'app-queue-page',
  standalone: true,
  imports: [FormsModule, MyGridComponent, PageHeaderComponent, FormFieldComponent, InputComponent, MultiselectComponent, DatePickerComponent, ReviewDialog],
  templateUrl: './queue.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QueuePage extends RequestList {
  readonly grid = viewChild(MyGridComponent);
  readonly queue = queueFor(inject(ActivatedRoute).snapshot.data['kind']);
  readonly columns = queueColumns;
  readonly labels = gridLabels('درخواست‌ها', this.queue.empty);
  readonly breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل بانک' }, { label: this.queue.title }];

  readonly rowActions: readonly MyGridRowAction<BranchRequest>[] = [
    {
      id: 'view',
      label: 'بررسی',
      icon: 'eye',
      variant: 'ghost',
      ariaLabel: (row) => `بررسی درخواست ${row.request?.trackingCode ?? ''}`,
      handler: (row) => this.open(row),
    },
  ];

  protected fixed(filters: BranchFilters): BranchFilters {
    // no status picked is the queue itself: the request's, or its revocation's (D73)
    return { ...filters, status: filters.status.length ? filters.status : this.queue.inbox, agency: [], name: '' };
  }
}
