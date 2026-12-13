import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { NEVER, firstValueFrom, of, throwError } from 'rxjs';
import { AgencyRequestsApi, emptyFilters } from '../../api/agency-requests.api';
import { FileSaver } from '@asanzeman/shared/download';
import { RequestsPage, exportErrorMessage, requestColumns } from './requests.page';

const save = vi.fn();

function setup(api: Partial<AgencyRequestsApi>) {
  TestBed.configureTestingModule({
    providers: [
      { provide: AgencyRequestsApi, useValue: api },
      { provide: FileSaver, useValue: { save } },
    ],
  });
  return TestBed.runInInjectionContext(() => new RequestsPage());
}

const fresh = () => setup({});
const query = { page: 2, pageSize: 10, sort: null, search: '', filters: emptyFilters };
const exportContext = { rows: [], columns: [], query, fileName: 'درخواست‌ها.csv', selectedOnly: false };

describe('RequestsPage', () => {
  it('loads a page through the API and maps it for the grid', async () => {
    const list = vi.fn().mockReturnValue(of({ items: [{ id: 'a' }], total: 31 }));
    const page = setup({ list });
    expect(await firstValueFrom(page.dataSource(query))).toEqual({ rows: [{ id: 'a' }], total: 31 });
    expect(list).toHaveBeenCalledWith(emptyFilters, 2, 10);
  });

  it('treats a page without items as empty', async () => {
    const page = setup({ list: () => of({}) });
    expect(await firstValueFrom(page.dataSource(query))).toEqual({ rows: [], total: 0 });
  });

  it('applies valid filters', () => {
    const page = setup({});
    page.draft.set({ ...emptyFilters, trackingCode: '0123' });
    page.apply();
    expect(page.applied().trackingCode).toBe('0123');
    expect(page.filterProblem()).toBe('');
  });

  it('refuses a backwards date range and keeps the last applied filters', () => {
    const page = setup({});
    page.draft.set({ ...emptyFilters, registeredFrom: '2026-12-01', registeredTo: '2026-11-01' });
    page.apply();
    expect(page.filterProblem()).toContain('تاریخ');
    expect(page.applied()).toEqual({ ...emptyFilters, status: [] });
  });

  it('filters by any of the nine statuses (D70)', () => {
    const page = setup({});
    expect(page.statusOptions.map((o) => o.value)).toEqual([
      'REGISTERED_AT_AGENCY', 'PENDING_BRANCH_REVIEW', 'UNDER_ACTION', 'ISSUED', 'REVOCATION_PENDING', 'REJECTED', 'CANCELLED', 'REVOKED', 'COMPLETED',
    ]);
    page.setStatuses(['ISSUED', 'COMPLETED']);
    page.apply();
    expect(page.applied().status).toEqual(['ISSUED', 'COMPLETED']);
    page.setStatuses(null);
    expect(page.draft().status).toEqual([]);
  });

  it('stores a changed filter field, and an empty value as blank', () => {
    const page = setup({});
    page.setFilter('name', 'علی');
    page.setFilter('type', 'REVOCATION');
    expect(page.draft()).toMatchObject({ name: 'علی', type: 'REVOCATION' });
    page.setFilter('type', null);
    page.setFilter('name', undefined);
    expect(page.draft()).toMatchObject({ name: '', type: '' });
  });

  it('stores a picked day as an iso string, and a cleared picker as blank', () => {
    const page = setup({});
    page.setDate('registeredFrom', { iso: '2026-11-26', display: 'x' });
    page.setDate('registeredTo', '2026-11-29');
    expect(page.draft()).toMatchObject({ registeredFrom: '2026-11-26', registeredTo: '2026-11-29' });
    page.setDate('registeredFrom', { iso: '', display: '' });
    page.setDate('registeredTo', null);
    expect(page.draft()).toMatchObject({ registeredFrom: '', registeredTo: '' });
  });

  it('has no registration button: registration is on «ثبت درخواست صدور» (D66)', () => {
    const page = setup({}) as unknown as Record<string, unknown>;
    expect(page['toolbarActions']).toBeUndefined();
    expect(page['registerOpen']).toBeUndefined();
  });

  it('does not fail when a request changes before the grid exists', () => {
    expect(() => setup({}).registered()).not.toThrow();
  });

  it('opens the details dialog from a row action, and closes it again', () => {
    const page = setup({});
    expect(page.detailsId()).toBeNull();
    page.rowActions[0].handler?.({ id: 'r7', trackingCode: 'T' });
    expect(page.detailsId()).toBe('r7');
    page.closeDetails();
    expect(page.detailsId()).toBeNull();
  });

  it('gives the row action a Persian accessible name, with the tracking code', () => {
    const label = fresh().rowActions[0].ariaLabel;
    expect(typeof label === 'function' ? label({ trackingCode: 'T1' }) : label).toContain('T1');
  });

  it('switches the details dialog to another request', () => {
    const p = fresh();
    p.showRequest('rev9');
    expect(p.detailsId()).toBe('rev9');
  });

  it('resets draft, applied filters and the message', () => {
    const page = setup({});
    page.draft.set({ ...emptyFilters, registeredFrom: '2026-12-01', registeredTo: '2026-11-01' });
    page.apply();
    page.reset();
    expect(page.draft()).toEqual({ ...emptyFilters, status: [] });
    expect(page.applied()).toEqual({ ...emptyFilters, status: [] });
    expect(page.filterProblem()).toBe('');
  });

  it('gives each row its id', () => {
    const page = setup({});
    expect(page.rowId({ id: 'abc' })).toBe('abc');
    expect(page.rowId({})).toBe('');
  });

  it('downloads the server CSV for the current filters', () => {
    const blob = new Blob(['x']);
    const exportCsv = vi.fn().mockReturnValue(of(blob));
    const page = setup({ exportCsv });
    page.csvExport.handler?.(exportContext);
    expect(exportCsv).toHaveBeenCalledWith(emptyFilters);
    expect(save).toHaveBeenCalledWith(blob, 'درخواست‌ها.csv');
    expect(page.exporting()).toBe(false);
  });

  it('shows a message when the export fails and allows a retry', () => {
    const exportCsv = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    const page = setup({ exportCsv });
    page.csvExport.handler?.(exportContext);
    expect(page.exportProblem()).toContain('ممکن نشد');
    expect(page.exporting()).toBe(false);
    page.csvExport.handler?.(exportContext);
    expect(exportCsv).toHaveBeenCalledTimes(2);
  });

  it('ignores a second export while one is running', () => {
    const exportCsv = vi.fn().mockReturnValue(NEVER);
    const page = setup({ exportCsv });
    page.csvExport.handler?.(exportContext);
    page.csvExport.handler?.(exportContext);
    expect(exportCsv).toHaveBeenCalledOnce();
    expect(page.exporting()).toBe(true);
  });
});

describe('exportErrorMessage', () => {
  it('blames the filters for a 400 and the system otherwise', () => {
    expect(exportErrorMessage(new HttpErrorResponse({ status: 400 }))).toContain('فیلترها');
    expect(exportErrorMessage(new HttpErrorResponse({ status: 500 }))).toContain('ممکن نشد');
    expect(exportErrorMessage(new Error('x'))).toContain('ممکن نشد');
  });
});

describe('requestColumns', () => {
  const row = {
    trackingCode: '012300420509080001',
    typeLabel: 'صدور',
    statusLabel: 'صادر شده',
    customerName: 'علی',
    customerCode: '1000000011',
    amount: 100000000,
    branchName: 'ولیعصر',
    dueDate: '1405/10/15',
    registeredAtJalali: '1405/09/08 10:00:00',
    submittedAtJalali: '1405/09/08 11:00:00',
    rejectedAtJalali: '1405/09/09 09:00:00',
    rejectionReason: 'مدارک ناقص',
    rejectionComment: 'مهر ندارد',
    issuedAtJalali: '1405/09/10 09:00:00',
    revokedAtJalali: '1405/09/11 09:00:00',
    lastInquiryLabel: 'موفق',
    customerMobile: '09121234567',
  };
  const values = (r: object) => requestColumns.map((c) => c.value?.(r));

  it('shows every field of a request', () => {
    expect(values(row)).toEqual([
      '012300420509080001', 'صدور', 'صادر شده', 'علی', '1000000011',
      new Intl.NumberFormat('fa-IR').format(100000000), 'ولیعصر', '1405/10/15', '1405/09/08',
      '1405/09/08 11:00:00', '1405/09/09 09:00:00', 'مدارک ناقص', 'مهر ندارد', '1405/09/10 09:00:00', '1405/09/11 09:00:00',
      'موفق', '09121234567',
    ]);
  });

  it('shows blanks for missing fields and falls back to the branch code', () => {
    expect(values({})).toEqual(requestColumns.map(() => ''));
    expect(requestColumns.find((c) => c.id === 'branch')?.value?.({ branchCode: '0123' })).toBe('0123');
  });
});
