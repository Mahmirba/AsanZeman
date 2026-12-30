import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, firstValueFrom, of, throwError, type Observable } from 'rxjs';
import { AdminAgency, AdminAgencyBody, AdminAgencyProfile, AdminAgencyRegistration, AdminApi } from '../../api/admin.api';
import { AgenciesPage, agencyColumns } from './agencies.page';

const agencies: AdminAgency[] = [
  { id: 'a1', cif: '9001', code: '0042', name: 'Sky Travel', mobile: '02188776655', active: true, nationalId: '10101234567', address: 'Tehran' },
  { id: 'a2', cif: '9002', code: '0050', name: 'Blue Tours', mobile: '09121234567', active: false, createdBy: 'maryam', createdAtJalali: '1405/09/02 13:30:00' },
];
const profile: AdminAgencyProfile = { nationalId: '10101234560', cif: '9003', name: 'New Air', address: 'Shiraz', mobile: '09171234567' };

interface Fakes {
  update?: () => Observable<unknown>;
  lookup?: () => Observable<AdminAgencyProfile>;
  register?: () => Observable<AdminAgency>;
}

function setup(fakes: Fakes = {}) {
  const updates: { id: string; body: AdminAgencyBody }[] = [];
  const lookups: string[] = [];
  const registrations: AdminAgencyRegistration[] = [];
  TestBed.configureTestingModule({
    providers: [
      {
        provide: AdminApi,
        useValue: {
          agencies: () => of(agencies),
          updateAgency: (id: string, body: AdminAgencyBody) => (updates.push({ id, body }), (fakes.update ?? (() => of({})))()),
          lookupAgency: (nationalId: string) => (lookups.push(nationalId), (fakes.lookup ?? (() => of(profile)))()),
          registerAgency: (body: AdminAgencyRegistration) =>
            (registrations.push(body), (fakes.register ?? (() => of({ id: 'a3', code: '0051' })))()),
        },
      },
    ],
  });
  TestBed.overrideComponent(AgenciesPage, { set: { template: '' } });
  const page = TestBed.createComponent(AgenciesPage).componentInstance;
  const load = (search = '') => firstValueFrom(page.dataSource({ page: 1, pageSize: 10, sort: null, search, filters: {} }));
  return { page, updates, lookups, registrations, load };
}

const problem = (detail: string) => () => throwError(() => new HttpErrorResponse({ status: 400, error: { detail } }));

describe('AgenciesPage', () => {
  it('shows the columns of UC-AZS-7, customer number first', () => {
    expect(agencyColumns.map((c) => c.id)).toEqual(['cif', 'name', 'address', 'code', 'mobile', 'nationalId', 'createdBy', 'createdAt', 'active']);
    expect(agencyColumns.find((c) => c.id === 'mobile')?.header).toBe('شماره تماس');
    expect(agencyColumns.map((c) => c.value?.(agencies[1]))).toEqual(['9002', 'Blue Tours', '', '0050', '09121234567', '', 'maryam', '1405/09/02 13:30:00', 'غیرفعال']);
  });

  it('searches by name, code, customer number, contact number or national ID (UC-AZS-7)', async () => {
    const { load } = setup();
    expect((await load()).total).toBe(2);
    expect((await load('۰۰۵۰')).rows.map((a) => a.id)).toEqual(['a2']);
    expect((await load('sky')).rows.map((a) => a.id)).toEqual(['a1']);
    expect((await load('0912')).rows.map((a) => a.id)).toEqual(['a2']);
    expect((await load('1010')).rows.map((a) => a.id)).toEqual(['a1']);
  });

  it('finds an agency by its national ID, registers it and says which code it got (D61)', () => {
    const { page, lookups, registrations } = setup();
    page.startRegister();
    expect(page.registerOpen()).toBe(true);
    page.register(); // nothing found yet
    expect(registrations).toEqual([]);

    page.setNationalId('۱۰۱۰۱۲۳۴۵۶۰');
    page.search();
    expect(lookups).toEqual(['10101234560']);
    expect(page.found()).toEqual(profile);

    // the national ID alone: the contact number comes from Yaghut (D63)
    page.register();
    expect(registrations).toEqual([{ nationalId: '10101234560' }]);
    expect(page.registerOpen()).toBe(false);
    expect(page.done()).toBe('عملیات با موفقیت انجام شد. کد آژانس: 0051');
  });

  it('checks the national ID before asking, and a new one drops what was found', () => {
    const { page, lookups } = setup();
    page.startRegister();
    page.setNationalId(null);
    page.search();
    expect(page.problem()).toContain('وارد کنید');
    page.setNationalId('123');
    page.search();
    expect(page.problem()).toContain('۱۰ یا ۱۱ رقم');
    expect(lookups).toEqual([]);

    page.setNationalId('10101234560');
    page.search();
    expect(page.found()).not.toBeNull();
    page.setNationalId('10101234561');
    expect(page.found()).toBeNull();
  });

  it('shows why the search failed: not a bank customer, or a technical failure', () => {
    const { page } = setup({ lookup: problem('این مشتری در بانک تعریف نشده است.') });
    page.startRegister();
    page.setNationalId('10101234560');
    page.search();
    expect(page.problem()).toBe('این مشتری در بانک تعریف نشده است.');
    expect(page.found()).toBeNull();
    expect(page.searching()).toBe(false);
  });

  it('falls back to a general message when the search or the registration fails without a detail', () => {
    const down = () => throwError(() => new Error('down'));
    const { page } = setup({ lookup: down });
    page.startRegister();
    page.setNationalId('10101234560');
    page.search();
    expect(page.problem()).toContain('جستجوی آژانس ممکن نشد');

    TestBed.resetTestingModule();
    const failing = setup({ register: down });
    failing.page.startRegister();
    failing.page.setNationalId('10101234560');
    failing.page.search();
    failing.page.register();
    expect(failing.page.problem()).toContain('ثبت آژانس ممکن نشد');
    expect(failing.page.registerOpen()).toBe(true);
    expect(failing.page.saving()).toBe(false);
  });

  it('shows a taken agency, and closes the form only when nothing is running', () => {
    const { page } = setup({ register: problem('این آژانس قبلاً ثبت شده است.') });
    page.startRegister();
    page.setNationalId('10101234560');
    page.search();
    page.register();
    expect(page.problem()).toBe('این آژانس قبلاً ثبت شده است.');
    page.saving.set(true);
    page.closeRegister();
    expect(page.registerOpen()).toBe(true);
    page.search(); // ignored while saving
    page.saving.set(false);
    page.closeRegister();
    expect(page.registerOpen()).toBe(false);
  });

  it('changes an agency keeping its code', () => {
    const { page, updates } = setup();
    page.edit(agencies[0]);
    expect(page.editing()).toBe(agencies[0]);
    page.set('name', 'Sky Air');
    page.save();
    expect(updates[0]).toEqual({ id: 'a1', body: { cif: '9001', code: '0042', name: 'Sky Air', active: true } });
    expect(page.done()).toContain('موفقیت');
  });

  it('switches an agency on after the confirmation, and reports a failure', () => {
    const { page, updates } = setup();
    page.askToggle(agencies[1]);
    page.cancelToggle();
    expect(page.toggling()).toBeNull();
    page.confirmToggle();
    expect(updates).toEqual([]);
    page.askToggle(agencies[1]);
    page.confirmToggle();
    expect(updates[0]).toEqual({ id: 'a2', body: { cif: '9002', code: '0050', name: 'Blue Tours', active: true } });
    expect(page.done()).toContain('فعال/غیرفعال‌سازی');

    TestBed.resetTestingModule();
    const failing = setup({ update: () => throwError(() => new Error('down')) });
    failing.page.askToggle(agencies[0]);
    failing.page.confirmToggle();
    expect(failing.page.failed()).toContain('ممکن نشد');
    failing.page.startRegister();
    expect(failing.page.failed()).toBe('');
  });

  it('drops the answer of a search for a national ID the admin has changed meanwhile', () => {
    const answer = new Subject<AdminAgencyProfile>();
    const { page, registrations } = setup({ lookup: () => answer });
    page.startRegister();
    page.setNationalId('10101234560');
    page.search();

    page.setNationalId('10101234578');
    answer.next(profile);

    expect(page.searching()).toBe(false);
    expect(page.found()).toBeNull();
    page.register(); // nothing was found for the national ID on screen
    expect(registrations).toEqual([]);
  });

  it('drops the failure of a search for an older national ID too', () => {
    const answer = new Subject<AdminAgencyProfile>();
    const { page } = setup({ lookup: () => answer });
    page.startRegister();
    page.setNationalId('10101234560');
    page.search();

    page.setNationalId('10101234578');
    answer.error(new HttpErrorResponse({ status: 404, error: { detail: 'آژانسی یافت نشد.' } }));

    expect(page.problem()).toBe('');
  });
});