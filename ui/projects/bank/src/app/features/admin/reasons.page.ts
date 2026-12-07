import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { FormFieldComponent, TextareaComponent } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridColumn, MyGridDataSource, MyGridRowAction, MyGridToolbarAction } from '@sbui/patterns';
import { AlertComponent, ButtonComponent, ConfirmDialogComponent, ModalComponent } from '@sbui/ui';
import { map } from 'rxjs';
import { problemDetail } from '@asanzeman/shared/problem';
import { AdminApi, AdminReason } from '../../api/admin.api';
import { gridLabels } from '../grid-labels';
import { REASON_MAX, ReasonDraft, matching, pageOf, reasonBody, reasonDraft, toggleTexts, toggledReason } from './admin.model';

type Kind = 'ISSUANCE' | 'REVOCATION';

export const reasonTitles: Readonly<Record<Kind, string>> = {
  ISSUANCE: 'تعریف دلایل رد درخواست صدور ضمانت‌نامه',
  REVOCATION: 'تعریف دلایل رد درخواست ابطال ضمانت‌نامه',
};

export const reasonColumns: readonly MyGridColumn<AdminReason>[] = [
  { id: 'text', header: 'دلیل رد درخواست', value: (row) => row.text ?? '' },
  { id: 'createdBy', header: 'ایجادکننده', value: (row) => row.createdBy ?? '', width: '9rem' },
  { id: 'createdAt', header: 'تاریخ ایجاد', value: (row) => row.createdAtJalali ?? '', width: '11rem' },
  { id: 'active', header: 'وضعیت', value: (row) => (row.active ? 'فعال' : 'غیرفعال'), width: '8rem' },
];

/**
 * The reasons a branch may give when it rejects an issuance request (SRS UC-AZS-5) or a revocation request (UC-AZS-6);
 * the route's data says which. Add, edit, switch on or off after a confirmation, and search; a switched-off reason stays
 * listed but the branch can no longer pick it.
 */
@Component({
  selector: 'app-reasons-page',
  standalone: true,
  imports: [AlertComponent, ButtonComponent, ConfirmDialogComponent, FormFieldComponent, FormsModule, ModalComponent, MyGridComponent, PageHeaderComponent, TextareaComponent],
  templateUrl: './reasons.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReasonsPage {
  private readonly api = inject(AdminApi);

  readonly kind: Kind = inject(ActivatedRoute).snapshot.data['kind'] === 'REVOCATION' ? 'REVOCATION' : 'ISSUANCE';
  readonly title = reasonTitles[this.kind];
  readonly maxLength = REASON_MAX;
  readonly grid = viewChild(MyGridComponent);
  readonly columns = reasonColumns;
  readonly labels = gridLabels('دلایل رد', 'هنوز دلیلی تعریف نشده است.');
  readonly breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل بانک' }, { label: 'اطلاعات پایه' }, { label: this.title }];
  readonly rowId = (row: AdminReason): string => row.id ?? '';
  readonly toggleTexts = toggleTexts;

  readonly editingId = signal<string | null>(null);
  readonly formOpen = signal(false);
  readonly draft = signal<ReasonDraft>(reasonDraft(null));
  readonly saving = signal(false);
  readonly problem = signal('');
  /** The reason waiting for the «فعال/غیرفعال‌سازی» confirmation. */
  readonly toggling = signal<AdminReason | null>(null);
  readonly done = signal('');
  readonly failed = signal('');
  /** This kind's reasons as last loaded: the duplicate check reads them. */
  private rows: readonly AdminReason[] = [];

  readonly toolbarActions: readonly MyGridToolbarAction[] = [
    { id: 'add', label: 'افزودن دلیل', icon: 'plus', variant: 'primary', handler: () => this.edit(null) },
  ];
  readonly rowActions: readonly MyGridRowAction<AdminReason>[] = [
    { id: 'edit', label: 'ویرایش', icon: 'edit', variant: 'ghost', ariaLabel: (row) => `ویرایش دلیل ${row.text ?? ''}`, handler: (row) => this.edit(row) },
    {
      id: 'toggle',
      label: 'فعال/غیرفعال‌سازی',
      icon: 'refresh',
      variant: 'ghost',
      ariaLabel: (row) => `${row.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'} دلیل ${row.text ?? ''}`,
      handler: (row) => this.askToggle(row),
    },
  ];

  readonly dataSource: MyGridDataSource<AdminReason, Record<string, never>> = (query) =>
    this.api.reasons().pipe(
      map((all) => {
        this.rows = all.filter((r) => r.kind === this.kind);
        return pageOf(matching(this.rows, query.search, (r) => [r.text]), query.page, query.pageSize);
      }),
    );

  edit(reason: AdminReason | null): void {
    this.editingId.set(reason?.id ?? null);
    this.draft.set({ ...reasonDraft(reason), kind: this.kind });
    this.problem.set('');
    this.done.set('');
    this.failed.set('');
    this.formOpen.set(true);
  }

  setText(value: string | null | undefined): void {
    this.draft.update((draft) => ({ ...draft, text: value ?? '' }));
  }

  close(): void {
    if (!this.saving()) this.formOpen.set(false);
  }

  save(): void {
    if (this.saving()) return;
    const body = reasonBody(this.draft(), this.rows, this.editingId());
    if (typeof body === 'string') {
      this.problem.set(body);
      return;
    }
    this.problem.set('');
    this.saving.set(true);
    this.api.saveReason(this.editingId(), body).subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.done.set('عملیات با موفقیت انجام شد.');
        this.grid()?.reload();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.problem.set(problemDetail(error) ?? 'ذخیرهٔ دلیل ممکن نشد. بعداً دوباره تلاش کنید.');
      },
    });
  }

  askToggle(reason: AdminReason): void {
    this.done.set('');
    this.failed.set('');
    this.toggling.set(reason);
  }

  cancelToggle(): void {
    if (!this.saving()) this.toggling.set(null);
  }

  confirmToggle(): void {
    const reason = this.toggling();
    if (!reason?.id || this.saving()) return;
    this.saving.set(true);
    this.api.saveReason(reason.id, toggledReason(reason)).subscribe({
      next: () => {
        this.saving.set(false);
        this.toggling.set(null);
        this.done.set(toggleTexts.done);
        this.grid()?.reload();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.toggling.set(null);
        this.failed.set(problemDetail(error) ?? toggleTexts.failed);
      },
    });
  }
}
