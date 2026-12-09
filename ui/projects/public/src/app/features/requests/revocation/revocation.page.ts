import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePickerComponent, FormFieldComponent, InputComponent } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridDataSource, MyGridRowAction } from '@sbui/patterns';
import { map } from 'rxjs';
import { pickedDay } from '@asanzeman/shared/day';
import { AgencyRequestFilters, AgencyRequestsApi, RequestSummary, emptyFilters, filterError } from '../../../api/agency-requests.api';
import { RequestDetailsDialog } from '../details/request-details.dialog';
import { gridLabels, requestColumns } from '../requests.page';

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل آژانس' }, { label: 'ثبت درخواست ابطال ضمانت‌نامه' }];

/**
 * «ثبت درخواست ابطال ضمانت‌نامه» (SRS UC-AZS-11): the agency's revocation requests, to follow them; each opens its
 * details. A revocation is asked for on the issuance page, from the request it undoes (D66).
 */
@Component({
  selector: 'app-revocation-page',
  standalone: true,
  imports: [DatePickerComponent, FormFieldComponent, FormsModule, InputComponent, MyGridComponent, PageHeaderComponent, RequestDetailsDialog],
  templateUrl: './revocation.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RevocationPage {
  private readonly list = inject(AgencyRequestsApi);

  readonly grid = viewChild(MyGridComponent);
  readonly columns = requestColumns.filter((c) => c.id !== 'type');
  readonly labels = { ...gridLabels, emptyDescription: 'هنوز درخواست ابطالی برای این آژانس ثبت نشده است.' };
  readonly breadcrumbs = breadcrumbs;
  readonly rowId = (row: RequestSummary): string => row.id ?? '';

  readonly draft = signal<AgencyRequestFilters>({ ...emptyFilters });
  readonly applied = signal<AgencyRequestFilters>({ ...emptyFilters });
  readonly filterProblem = signal('');
  readonly detailsId = signal<string | null>(null);

  readonly rowActions: readonly MyGridRowAction<RequestSummary>[] = [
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
      .list({ ...query.filters, type: 'REVOCATION' }, query.page, query.pageSize)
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
