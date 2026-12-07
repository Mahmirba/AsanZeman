import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FormFieldComponent, InputComponent, SwitchComponent } from '@sbui/forms';
import { PageHeaderComponent, type BreadcrumbItem } from '@sbui/layout';
import { MyGridComponent } from '@sbui/patterns';
import type { MyGridColumn, MyGridDataSource, MyGridRowAction, MyGridToolbarAction } from '@sbui/patterns';
import { AlertComponent, ButtonComponent, ConfirmDialogComponent, ModalComponent } from '@sbui/ui';
import { map } from 'rxjs';
import { problemDetail } from '@asanzeman/shared/problem';
import { AdminAgency, AdminAgencyProfile, AdminApi } from '../../api/admin.api';
import { gridLabels } from '../grid-labels';
import { AgencyDraft, agencyBody, agencyDraft, matching, nationalIdOf, pageOf, registrationBody, toggleTexts, toggledAgency } from './admin.model';

export const agencyColumns: readonly MyGridColumn<AdminAgency>[] = [
  { id: 'cif', header: 'شمارهٔ مشتری', value: (row) => row.cif ?? '', width: '9rem' },
  { id: 'name', header: 'نام آژانس', value: (row) => row.name ?? '' },
  { id: 'address', header: 'آدرس', value: (row) => row.address ?? '' },
  { id: 'code', header: 'کد آژانس', value: (row) => row.code ?? '', width: '7rem' },
  { id: 'phone', header: 'تلفن', value: (row) => row.phone ?? '', width: '9rem' },
  { id: 'nationalId', header: 'شناسهٔ ملی', value: (row) => row.nationalId ?? '', width: '9rem' },
  { id: 'mobile', header: 'موبایل', value: (row) => row.mobile ?? '', width: '9rem' },
  { id: 'createdBy', header: 'ایجادکننده', value: (row) => row.createdBy ?? '', width: '9rem' },
  { id: 'createdAt', header: 'تاریخ ایجاد', value: (row) => row.createdAtJalali ?? '', width: '11rem' },
  { id: 'active', header: 'وضعیت', value: (row) => (row.active ? 'فعال' : 'غیرفعال'), width: '7rem' },
];

export const breadcrumbs: readonly BreadcrumbItem[] = [{ label: 'پنل بانک' }, { label: 'اطلاعات پایه' }, { label: 'تعریف آژانس‌های هواپیمایی مجاز' }];

/**
 * The allowed travel agencies (SRS UC-AZS-7, 6.4, D61). A new agency is found by its national ID in Yaghut
 * («جستجو») and stored as Yaghut describes it («ثبت»), under the next agency code the system gives it. An agency can
 * be changed, searched, and switched on or off after a confirmation. It signs in with its Yaghut customer number; only
 * an active agency may sign in and register requests.
 */
@Component({
  selector: 'app-agencies-page',
  standalone: true,
  imports: [AlertComponent, ButtonComponent, ConfirmDialogComponent, FormFieldComponent, FormsModule, InputComponent, ModalComponent, MyGridComponent, PageHeaderComponent, SwitchComponent],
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
  readonly toggleTexts = toggleTexts;
  /** The agency waiting for the «فعال/غیرفعال‌سازی» confirmation. */
  readonly toggling = signal<AdminAgency | null>(null);
  readonly done = signal('');
  readonly failed = signal('');

  /** The «افزودن آژانس» form: the national ID searched for, what Yaghut found, and the optional mobile. */
  readonly registerOpen = signal(false);
  readonly nationalId = signal('');
  readonly registerMobile = signal('');
  readonly found = signal<AdminAgencyProfile | null>(null);
  readonly searching = signal(false);

  readonly toolbarActions: readonly MyGridToolbarAction[] = [
    { id: 'add', label: 'افزودن آژانس', icon: 'plus', variant: 'primary', handler: () => this.startRegister() },
  ];
  readonly rowActions: readonly MyGridRowAction<AdminAgency>[] = [
    { id: 'edit', label: 'ویرایش', icon: 'edit', variant: 'ghost', ariaLabel: (row) => `ویرایش آژانس ${row.name ?? ''}`, handler: (row) => this.edit(row) },
    {
      id: 'toggle',
      label: 'فعال/غیرفعال‌سازی',
      icon: 'refresh',
      variant: 'ghost',
      ariaLabel: (row) => `${row.active ? 'غیرفعال‌سازی' : 'فعال‌سازی'} آژانس ${row.name ?? ''}`,
      handler: (row) => this.askToggle(row),
    },
  ];

  readonly dataSource: MyGridDataSource<AdminAgency, Record<string, never>> = (query) =>
    this.api
      .agencies()
      .pipe(map((rows) => pageOf(matching(rows, query.search, (a) => [a.name, a.code, a.cif, a.mobile, a.nationalId, a.phone, a.address]), query.page, query.pageSize)));

  /** The agency being changed, with the code and the details from Yaghut the form only shows. */
  readonly editing = signal<AdminAgency | null>(null);

  startRegister(): void {
    this.nationalId.set('');
    this.registerMobile.set('');
    this.found.set(null);
    this.clearAlerts();
    this.registerOpen.set(true);
  }

  /** A new national ID makes what was found for the old one stale. */
  setNationalId(value: string | null | undefined): void {
    this.nationalId.set(value ?? '');
    this.found.set(null);
  }

  setRegisterMobile(value: string | null | undefined): void {
    this.registerMobile.set(value ?? '');
  }

  /** «جستجو» (UC-AZS-7, step 4). */
  search(): void {
    if (this.searching() || this.saving()) return;
    const id = nationalIdOf(this.nationalId());
    if (typeof id === 'string') {
      this.problem.set(id);
      return;
    }
    this.problem.set('');
    this.found.set(null);
    this.searching.set(true);
    this.api.lookupAgency(id.nationalId).subscribe({
      next: (profile) => {
        this.searching.set(false);
        this.found.set(profile);
      },
      error: (error: unknown) => {
        this.searching.set(false);
        this.problem.set(problemDetail(error) ?? 'جستجوی آژانس ممکن نشد. بعداً دوباره تلاش کنید.');
      },
    });
  }

  /** «ثبت» (step 6): only after a successful «جستجو». */
  register(): void {
    const profile = this.found();
    if (!profile?.nationalId || this.saving()) return;
    const body = registrationBody(profile.nationalId, this.registerMobile());
    if (typeof body === 'string') {
      this.problem.set(body);
      return;
    }
    this.problem.set('');
    this.saving.set(true);
    this.api.registerAgency(body).subscribe({
      next: (agency) => {
        this.saving.set(false);
        this.registerOpen.set(false);
        this.done.set(`عملیات با موفقیت انجام شد. کد آژانس: ${agency.code ?? ''}`);
        this.grid()?.reload();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.problem.set(problemDetail(error) ?? 'ثبت آژانس ممکن نشد. بعداً دوباره تلاش کنید.');
      },
    });
  }

  closeRegister(): void {
    if (!this.saving() && !this.searching()) this.registerOpen.set(false);
  }

  edit(agency: AdminAgency): void {
    this.editingId.set(agency.id ?? null);
    this.editing.set(agency);
    this.draft.set(agencyDraft(agency));
    this.clearAlerts();
    this.formOpen.set(true);
  }

  private clearAlerts(): void {
    this.problem.set('');
    this.done.set('');
    this.failed.set('');
  }

  set<K extends keyof AgencyDraft>(key: K, value: AgencyDraft[K] | null | undefined): void {
    this.draft.update((draft) => ({ ...draft, [key]: value ?? (typeof draft[key] === 'boolean' ? false : '') }));
  }

  close(): void {
    if (!this.saving()) this.formOpen.set(false);
  }

  save(): void {
    const id = this.editingId();
    if (!id || this.saving()) return;
    const body = agencyBody(this.draft());
    if (typeof body === 'string') {
      this.problem.set(body);
      return;
    }
    this.problem.set('');
    this.saving.set(true);
    this.api.updateAgency(id, body).subscribe({
      next: () => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.done.set('عملیات با موفقیت انجام شد.');
        this.grid()?.reload();
      },
      error: (error: unknown) => {
        this.saving.set(false);
        this.problem.set(problemDetail(error) ?? 'ذخیرهٔ آژانس ممکن نشد. بعداً دوباره تلاش کنید.');
      },
    });
  }

  askToggle(agency: AdminAgency): void {
    this.done.set('');
    this.failed.set('');
    this.toggling.set(agency);
  }

  cancelToggle(): void {
    if (!this.saving()) this.toggling.set(null);
  }

  confirmToggle(): void {
    const agency = this.toggling();
    if (!agency?.id || this.saving()) return;
    this.saving.set(true);
    this.api.updateAgency(agency.id, toggledAgency(agency)).subscribe({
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
