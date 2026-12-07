import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AdminApi, AdminReason, AdminReasonBody } from '../../api/admin.api';
import { ReasonsPage, reasonColumns } from './reasons.page';

const reasons: AdminReason[] = [
  { id: 'i1', kind: 'ISSUANCE', text: 'وثیقه معتبر نیست', sortOrder: 0, active: true, createdBy: 'maryam', createdAtJalali: '1405/09/02 13:30:00' },
  { id: 'i2', kind: 'ISSUANCE', text: 'شرایط اولیه ندارد', sortOrder: 1, active: false },
  { id: 'v1', kind: 'REVOCATION', text: 'سایر', sortOrder: 0, active: true },
];

function setup(kind: string, save: (id: string | null, body: AdminReasonBody) => unknown = () => of({})) {
  const calls: { id: string | null; body: AdminReasonBody }[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: AdminApi, useValue: { reasons: () => of(reasons), saveReason: (id: string | null, body: AdminReasonBody) => (calls.push({ id, body }), save(id, body)) } },
      { provide: ActivatedRoute, useValue: { snapshot: { data: { kind } } } },
    ],
  });
  TestBed.overrideComponent(ReasonsPage, { set: { template: '' } });
  const page = TestBed.createComponent(ReasonsPage).componentInstance;
  const load = (search = '') => firstValueFrom(page.dataSource({ page: 1, pageSize: 10, sort: null, search, filters: {} }));
  return { page, calls, load };
}

describe('ReasonsPage', () => {
  it('shows who entered each reason and when (UC-AZS-5, 6)', () => {
    expect(reasonColumns.map((c) => c.header)).toEqual(['دلیل رد درخواست', 'ایجادکننده', 'تاریخ ایجاد', 'وضعیت']);
    expect(reasonColumns.map((c) => c.value?.(reasons[0]))).toEqual(['وثیقه معتبر نیست', 'maryam', '1405/09/02 13:30:00', 'فعال']);
    expect(reasonColumns.map((c) => c.value?.(reasons[2]))).toEqual(['سایر', '', '', 'فعال']);
  });

  it('lists only its own kind and searches it (UC-AZS-5)', async () => {
    const { page, load } = setup('ISSUANCE');
    expect(page.title).toContain('صدور');
    expect((await load()).rows.map((r) => r.id)).toEqual(['i1', 'i2']);
    expect((await load('وثیقه')).rows.map((r) => r.id)).toEqual(['i1']);
  });

  it('adds a revocation reason, refusing a duplicate and an empty text (UC-AZS-6)', async () => {
    const { page, calls, load } = setup('REVOCATION');
    await load();
    page.edit(null);
    page.save();
    expect(page.problem()).toContain('فیلد اجباری');
    page.setText(' سایر ');
    page.save();
    expect(page.problem()).toBe('دلیل رد درخواست تکراری است.');
    page.setText('محدودیت در سپرده');
    page.save();
    expect(calls).toEqual([{ id: null, body: { kind: 'REVOCATION', text: 'محدودیت در سپرده', sortOrder: 0, active: true } }]);
    expect(page.formOpen()).toBe(false);
    expect(page.done()).toContain('موفقیت');
  });

  it('edits a reason under its own id and shows the backend message on failure', async () => {
    const { page, calls, load } = setup('ISSUANCE', () => throwError(() => new Error('down')));
    await load();
    page.edit(reasons[0]);
    page.setText(null);
    page.setText('وثیقه معتبر نیست');
    page.save();
    expect(calls[0].id).toBe('i1');
    expect(page.problem()).toContain('ممکن نشد');
    page.close();
    expect(page.formOpen()).toBe(false); // saving has ended, so the form closes
  });

  it('switches a reason off after the confirmation and says so', () => {
    const { page, calls } = setup('ISSUANCE');
    page.askToggle(reasons[0]);
    expect(page.toggling()).toBe(reasons[0]);
    page.cancelToggle();
    expect(page.toggling()).toBeNull();
    page.confirmToggle(); // nothing waiting: nothing sent
    expect(calls).toEqual([]);
    page.askToggle(reasons[0]);
    page.confirmToggle();
    expect(calls[0]).toEqual({ id: 'i1', body: { kind: 'ISSUANCE', text: 'وثیقه معتبر نیست', sortOrder: 0, active: false } });
    expect(page.done()).toBe('عملیات فعال/غیرفعال‌سازی با موفقیت انجام شد.');
  });

  it('says so when switching fails', () => {
    const { page } = setup('ISSUANCE', () => throwError(() => new Error('down')));
    page.askToggle(reasons[1]);
    page.confirmToggle();
    expect(page.failed()).toContain('ممکن نشد');
    expect(page.toggling()).toBeNull();
    page.edit(null);
    expect(page.failed()).toBe('');
  });
});
