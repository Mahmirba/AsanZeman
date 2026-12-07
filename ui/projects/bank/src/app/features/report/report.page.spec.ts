import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { BankSessionStore } from '../../auth/bank-session.store';
import { BranchFilters, BranchRequestsApi, emptyBranchFilters } from '../../api/branch-requests.api';
import { FileSaver } from '@asanzeman/shared/download';
import { reportColumns, reportStatuses } from '../requests.model';
import { ReportPage } from './report.page';

function setup(api: Record<string, unknown>) {
  const saved: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: BranchRequestsApi, useValue: { agencies: () => of([{ code: '0042', name: 'Sky' }]), ...api } },
      { provide: BankSessionStore, useValue: { user: signal(null) } },
      { provide: FileSaver, useValue: { save: (_: Blob, name: string) => saved.push(name) } },
    ],
  });
  TestBed.overrideComponent(ReportPage, { set: { template: '' } });
  const page = TestBed.createComponent(ReportPage).componentInstance;
  const query = (filters: BranchFilters) => ({ page: 1, pageSize: 20, sort: null, search: '', filters });
  return { page, saved, query };
}

describe('ReportPage', () => {
  it('fills the agency list and searches every status when none is picked (UC-AZS-14)', async () => {
    const sent: BranchFilters[] = [];
    const { page, query } = setup({ list: (f: BranchFilters) => (sent.push(f), of({ items: [{ request: { id: 'r' } }], total: 1 })) });
    expect(page.agencyOptions()).toEqual([{ value: '0042', label: 'Sky (0042)' }]);
    expect(page.labels.export).toContain('اکسل');
    const result = await firstValueFrom(page.dataSource(query({ ...emptyBranchFilters, agency: ['0042'], type: ['ISSUANCE'] })));
    expect(result.total).toBe(1);
    expect(sent[0].status).toEqual(reportStatuses.map((s) => s.value));
    expect(sent[0]).toMatchObject({ agency: ['0042'], type: ['ISSUANCE'] });
    await firstValueFrom(page.dataSource(query({ ...emptyBranchFilters, status: ['ISSUED'] })));
    expect(sent[1].status).toEqual(['ISSUED']);
  });

  it('leaves the agency list empty when it cannot be read', () => {
    const { page } = setup({ agencies: () => throwError(() => new Error('down')) });
    expect(page.agencyOptions()).toEqual([]);
  });

  it('downloads the same search as a CSV file, and says why when it cannot', () => {
    let filters: BranchFilters | null = null;
    let fail: unknown = null;
    const { page, saved, query } = setup({
      exportCsv: (f: BranchFilters) => {
        filters = f;
        return fail ? throwError(() => fail) : of(new Blob(['x']));
      },
    });
    page.csvExport.handler?.({ rows: [], columns: [], query: query(emptyBranchFilters), fileName: 'r.csv', selectedOnly: false });
    expect(saved).toEqual(['r.csv']);
    expect(filters!.status.length).toBe(reportStatuses.length);
    fail = new HttpErrorResponse({ status: 400 });
    page.csvExport.handler?.({ rows: [], columns: [], query: query(emptyBranchFilters), fileName: 'r.csv', selectedOnly: false });
    expect(page.exportProblem()).toContain('فیلترها');
    fail = new HttpErrorResponse({ status: 503 });
    page.csvExport.handler?.({ rows: [], columns: [], query: query(emptyBranchFilters), fileName: 'r.csv', selectedOnly: false });
    expect(page.exportProblem()).toContain('بعداً');
    expect(page.exporting()).toBe(false);
  });
});

describe('report columns (UC-AZS-14)', () => {
  const value = (id: string, row: object) => reportColumns.find((c) => c.id === id)?.value?.(row);

  it('shows when the request was completed, rejected, issued and revoked, and its last inquiry', () => {
    const row = {
      request: {
        submittedAtJalali: '1405/09/08 11:00:00',
        rejectedAtJalali: '1405/09/09 09:00:00',
        issuedAtJalali: '1405/09/10 09:00:00',
        revokedAtJalali: '1405/09/11 09:00:00',
        lastInquiryLabel: 'موفق',
      },
    };
    expect(['submittedAt', 'rejectedAt', 'issuedAt', 'revokedAt', 'lastInquiry'].map((id) => value(id, row))).toEqual([
      '1405/09/08 11:00:00', '1405/09/09 09:00:00', '1405/09/10 09:00:00', '1405/09/11 09:00:00', 'موفق',
    ]);
    expect(['submittedAt', 'rejectedAt', 'issuedAt', 'revokedAt', 'lastInquiry'].map((id) => value(id, {}))).toEqual(['', '', '', '', '']);
  });
});
