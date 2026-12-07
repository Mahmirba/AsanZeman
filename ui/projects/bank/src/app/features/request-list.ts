import { HttpErrorResponse } from '@angular/common/http';
import { inject, signal, type Signal } from '@angular/core';
import type { MyGridDataSource } from '@sbui/patterns';
import { map } from 'rxjs';
import { pickedDay } from '@asanzeman/shared/day';
import { FileSaver } from '@asanzeman/shared/download';
import { BranchFilters, BranchRequest, BranchRequestsApi, branchFilterError, emptyBranchFilters } from '../api/branch-requests.api';

/**
 * What the queues and the report share: the filter form (a draft, applied on «جستجو»), the grid's data source, the
 * review dialog, and the CSV export. {@link fixed} holds what the page always sends, such as the queue's request type.
 */
export abstract class RequestList {
  protected readonly api = inject(BranchRequestsApi);
  private readonly files = inject(FileSaver);

  /** The page's grid (a viewChild, which only the component class itself may declare). */
  abstract readonly grid: Signal<{ reload(): void } | undefined>;
  readonly rowId = (row: BranchRequest): string => row.request?.id ?? '';

  readonly draft = signal<BranchFilters>({ ...emptyBranchFilters });
  readonly applied = signal<BranchFilters>({ ...emptyBranchFilters });
  readonly filterProblem = signal('');
  readonly exportProblem = signal('');
  readonly exporting = signal(false);
  /** The request open in the review dialog; null while it is closed. */
  readonly reviewId = signal<string | null>(null);

  readonly dataSource: MyGridDataSource<BranchRequest, BranchFilters> = (query) =>
    this.api
      .list(this.fixed(query.filters), query.page, query.pageSize)
      .pipe(map((page) => ({ rows: page.items ?? [], total: page.total ?? 0 })));

  /** The filters as sent: the user's, with what this page always adds. */
  protected abstract fixed(filters: BranchFilters): BranchFilters;

  setDate(key: 'registeredFrom' | 'registeredTo', value: unknown): void {
    this.setFilter(key, pickedDay(value));
  }

  setFilter<K extends keyof BranchFilters>(key: K, value: BranchFilters[K] | null | undefined): void {
    this.draft.update((draft) => ({ ...draft, [key]: value ?? (Array.isArray(draft[key]) ? [] : '') }));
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

  open(row: BranchRequest): void {
    this.reviewId.set(row.request?.id ?? null);
  }

  closeReview(): void {
    this.reviewId.set(null);
  }

  /** A step was taken in the dialog: show the list as it is now. */
  changed(): void {
    this.grid()?.reload();
  }

  protected exportFile(filters: BranchFilters, fileName: string): void {
    if (this.exporting()) return;
    this.exportProblem.set('');
    this.exporting.set(true);
    this.api.exportCsv(this.fixed(filters)).subscribe({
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
