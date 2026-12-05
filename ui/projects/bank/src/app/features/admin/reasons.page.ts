import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FormFieldComponent, InputComponent, SelectComponent, SwitchComponent, TextareaComponent, type SelectOption } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridColumn, MyGridDataSource, MyGridRowAction, MyGridToolbarAction } from '@sbui/patterns';
import { AlertComponent, ButtonComponent, ModalComponent } from '@sbui/ui';
import { map } from 'rxjs';
import { problemDetail } from '@asanzeman/shared/problem';
import { AdminApi, AdminReason } from '../../api/admin.api';
import { gridLabels } from '../grid-labels';
import { ReasonDraft, pageOf, reasonBody, reasonDraft, reasonKindLabels } from './admin.model';

export const reasonColumns: readonly MyGridColumn<AdminReason>[] = [
  { id: 'kind', header: 'نوع', value: (row) => reasonKindLabels[row.kind ?? ''] ?? row.kind ?? '', width: '8rem' },
  { id: 'text', header: 'متن دلیل', value: (row) => row.text ?? '' },
  { id: 'sortOrder', header: 'ترتیب', value: (row) => String(row.sortOrder ?? ''), width: '6rem' },
  { id: 'active', header: 'وضعیت', value: (row) => (row.active ? 'فعال' : 'غیرفعال'), width: '7rem' },
];

export const kindOptions: readonly SelectOption<string>[] = [
  { label: reasonKindLabels['ISSUANCE'], value: 'ISSUANCE' },
  { label: reasonKindLabels['REVOCATION'], value: 'REVOCATION' },
];

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل بانک' }, { label: 'مدیریت' }, { label: 'دلایل رد' }];

/** The reasons a branch may give when it rejects an issuance or a revocation request; switched-off ones stay listed. */
@Component({
  selector: 'app-reasons-page',
  standalone: true,
  imports: [AlertComponent, ButtonComponent, FormFieldComponent, FormsModule, InputComponent, ModalComponent, MyGridComponent, PageHeaderComponent, SelectComponent, SwitchComponent, TextareaComponent],
  templateUrl: './reasons.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReasonsPage {
  private readonly api = inject(AdminApi);

  readonly grid = viewChild(MyGridComponent);
  readonly columns = reasonColumns;
  readonly labels = gridLabels('دلایل رد', 'هنوز دلیلی تعریف نشده است.');
  readonly kindOptions = kindOptions;
  readonly breadcrumbs = breadcrumbs;
  readonly rowId = (row: AdminReason): string => row.id ?? '';

  readonly editingId = signal<string | null>(null);
  readonly formOpen = signal(false);
  readonly draft = signal<ReasonDraft>(reasonDraft(null));
  readonly saving = signal(false);
  readonly problem = signal('');

  readonly toolbarActions: readonly MyGridToolbarAction[] = [
    { id: 'add', label: 'افزودن دلیل', icon: 'plus', variant: 'primary', handler: () => this.edit(null) },
  ];
  readonly rowActions: readonly MyGridRowAction<AdminReason>[] = [
    { id: 'edit', label: 'ویرایش', icon: 'edit', variant: 'ghost', ariaLabel: (row) => `ویرایش دلیل ${row.text ?? ''}`, handler: (row) => this.edit(row) },
  ];

  readonly dataSource: MyGridDataSource<AdminReason, Record<string, never>> = (query) =>
    this.api.reasons().pipe(map((rows) => pageOf(rows, query.page, query.pageSize)));

  edit(reason: AdminReason | null): void {
    this.editingId.set(reason?.id ?? null);
    this.draft.set(reasonDraft(reason));
    this.problem.set('');
    this.formOpen.set(true);
  }

  set<K extends keyof ReasonDraft>(key: K, value: ReasonDraft[K] | null | undefined): void {
    this.draft.update((draft) => ({ ...draft, [key]: value ?? (typeof draft[key] === 'boolean' ? false : '') }));
  }

  close(): void {
    if (!this.saving()) this.formOpen.set(false);
  }

  save(): void {
    if (this.saving()) return;
    const body = reasonBody(this.draft());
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
        this.grid()?.reload();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.problem.set(problemDetail(error) ?? 'ذخیرهٔ دلیل ممکن نشد. بعداً دوباره تلاش کنید.');
      },
    });
  }
}
