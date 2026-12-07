import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AdminAgency, AdminAgencyBody, AdminApi } from '../../api/admin.api';
import { AgenciesPage } from './agencies.page';

const agencies: AdminAgency[] = [
  { id: 'a1', cif: '9001', code: '0042', name: 'Sky Travel', mobile: null, active: true },
  { id: 'a2', cif: '9002', code: '0050', name: 'Blue Tours', mobile: '09121234567', active: false },
];

function setup(save: () => unknown = () => of({})) {
  const calls: { id: string | null; body: AdminAgencyBody }[] = [];
  TestBed.configureTestingModule({
    providers: [{ provide: AdminApi, useValue: { agencies: () => of(agencies), saveAgency: (id: string | null, body: AdminAgencyBody) => (calls.push({ id, body }), save()) } }],
  });
  TestBed.overrideComponent(AgenciesPage, { set: { template: '' } });
  const page = TestBed.createComponent(AgenciesPage).componentInstance;
  const load = (search = '') => firstValueFrom(page.dataSource({ page: 1, pageSize: 10, sort: null, search, filters: {} }));
  return { page, calls, load };
}

describe('AgenciesPage', () => {
  it('searches by name, code, customer number or mobile (UC-AZS-7)', async () => {
    const { load } = setup();
    expect((await load()).total).toBe(2);
    expect((await load('۰۰۵۰')).rows.map((a) => a.id)).toEqual(['a2']);
    expect((await load('sky')).rows.map((a) => a.id)).toEqual(['a1']);
    expect((await load('0912')).rows.map((a) => a.id)).toEqual(['a2']);
  });

  it('adds an agency and says so', () => {
    const { page, calls } = setup();
    page.edit(null);
    page.set('name', 'New');
    page.set('code', '0060');
    page.set('cif', '9003');
    page.set('mobile', null);
    page.save();
    expect(calls[0]).toEqual({ id: null, body: { cif: '9003', code: '0060', name: 'New', mobile: null, active: true } });
    expect(page.done()).toContain('موفقیت');
  });

  it('switches an agency on after the confirmation, and reports a failure', () => {
    const { page, calls } = setup();
    page.askToggle(agencies[1]);
    page.cancelToggle();
    expect(page.toggling()).toBeNull();
    page.confirmToggle();
    expect(calls).toEqual([]);
    page.askToggle(agencies[1]);
    page.confirmToggle();
    expect(calls[0]).toEqual({ id: 'a2', body: { cif: '9002', code: '0050', name: 'Blue Tours', mobile: '09121234567', active: true } });
    expect(page.done()).toContain('فعال/غیرفعال‌سازی');

    TestBed.resetTestingModule();
    const failing = setup(() => throwError(() => new Error('down')));
    failing.page.askToggle(agencies[0]);
    failing.page.confirmToggle();
    expect(failing.page.failed()).toContain('ممکن نشد');
    failing.page.edit(null);
    expect(failing.page.failed()).toBe('');
  });
});
