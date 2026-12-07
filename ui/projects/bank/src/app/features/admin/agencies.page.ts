import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FormFieldComponent, InputComponent, SwitchComponent } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridColumn, MyGridDataSource, MyGridRowAction, MyGridToolbarAction } from '@sbui/patterns';
import { AlertComponent, ButtonComponent, ModalComponent } from '@sbui/ui';
import { map } from 'rxjs';
import { problemDetail } from '@asanzeman/shared/problem';
import { AdminAgency, AdminApi } from '../../api/admin.api';
import { gridLabels } from '../grid-labels';
import { AgencyDraft, agencyBody, agencyDraft, pageOf } from './admin.model';

export const agencyColumns: readonly MyGridColumn<AdminAgency>[] = [
  { id: 'code', header: 'کد آژانس', value: (row) => row.code ?? '', width: '8rem' },
  { id: 'name', header: 'نام آژانس', value: (row) => row.name ?? '' },
  { id: 'cif', header: 'شمارهٔ مشتری', value: (row) => row.cif ?? '', width: '10rem' },
  { id: 'mobile', header: 'موبایل', value: (row) => row.mobile ?? '', width: '10rem' },
  { id: 'active', header: 'وضعیت', value: (row) => (row.active ? 'فعال' : 'غیرفعال'), width: '7rem' },
];

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل بانک' }, { label: 'مدیریت' }, { label: 'آژانس‌ها' }];

/** The admin's agencies (6.4): add, change, or switch off. An agency signs in with its Yaghut customer number. */
@Component({
  selector: 'app-agencies-page',
  standalone: true,
  imports: [AlertComponent, ButtonComponent, FormFieldComponent, FormsModule, InputComponent, ModalComponent, MyGridComponent, PageHeaderComponent, SwitchComponent],
  templateUrl: './agencies.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgenciesPage {
  private readonly api = inject(AdminApi);

  readonly grid = viewChild(MyGridComponent);
  readonly columns = agencyColumns;
  readonly labels = gridLabels('آژانس‌ها', 'هنوز آژانسی تعریف نشده است.');
  readonly breadcrumbs = breadcrumbs;
  readonly rowId = (row: AdminAgency): string => row.id ?? '';

  readonly editingId = signal<string | null>(null);
  readonly formOpen = signal(false);
  readonly draft = signal<AgencyDraft>(agencyDraft(null));
  readonly saving = signal(false);
  readonly problem = signal('');

  readonly toolbarActions: readonly MyGridToolbarAction[] = [
    { id: 'add', label: 'افزودن آژانس', icon: 'plus', variant: 'primary', handler: () => this.edit(null) },
  ];
  readonly rowActions: readonly MyGridRowAction<AdminAgency>[] = [
    { id: 'edit', label: 'ویرایش', icon: 'edit', variant: 'ghost', ariaLabel: (row) => `ویرایش آژانس ${row.name ?? ''}`, handler: (row) => this.edit(row) },
  ];

  readonly dataSource: MyGridDataSource<AdminAgency, Record<string, never>> = (query) =>
    this.api.agencies().pipe(map((rows) => pageOf(rows, query.page, query.pageSize)));

  edit(agency: AdminAgency | null): void {
    this.editingId.set(agency?.id ?? null);
    this.draft.set(agencyDraft(agency));
    this.problem.set('');
    this.formOpen.set(true);
  }

  set<K extends keyof AgencyDraft>(key: K, value: AgencyDraft[K] | null | undefined): void {
    this.draft.update((draft) => ({ ...draft, [key]: value ?? (typeof draft[key] === 'boolean' ? false : '') }));
  }

  close(): void {
    if (!this.saving()) this.formOpen.set(false);
  }

  save(): void {
    if (this.saving()) return;
    const body = agencyBody(this.draft());
    if (typeof body === 'string') {
      this.problem.set(body);
      return;
    }
    this.problem.set('');
    this.saving.set(true);
    this.api.saveAgency(this.editingId(), body).subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.grid()?.reload();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.problem.set(problemDetail(error) ?? 'ذخیرهٔ آژانس ممکن نشد. بعداً دوباره تلاش کنید.');
      },
    });
  }
}
