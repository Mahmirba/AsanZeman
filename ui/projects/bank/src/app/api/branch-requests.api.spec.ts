import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AdminApi } from './admin.api';
import { BranchRequestsApi, branchFilterError, emptyBranchFilters, toBranchParams } from './branch-requests.api';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(BranchRequestsApi), admin: TestBed.inject(AdminApi), backend: TestBed.inject(HttpTestingController) };
}

describe('BranchRequestsApi', () => {
  it('sends only the filters that are set, with Latin digits, Jalali dates and 0-based pages', () => {
    const params = toBranchParams(
      { ...emptyBranchFilters, status: ['ISSUED', 'REJECTED'], type: ['REVOCATION'], agency: ['0042'], name: ' علی ', nationalCode: ' ۱۰۰۰۰۰۰۰۱۱ ', registeredFrom: '2026-11-22' },
      { page: 2, size: 20 },
    );
    expect(params.getAll('status')).toEqual(['ISSUED', 'REJECTED']);
    expect(params.getAll('type')).toEqual(['REVOCATION']);
    expect(params.getAll('agency')).toEqual(['0042']);
    expect(params.get('name')).toBe('علی');
    expect(params.get('nationalCode')).toBe('1000000011');
    expect(params.get('registeredFrom')).toBe('1405/09/01');
    expect(params.has('trackingCode')).toBe(false);
    expect(params.get('page')).toBe('1');
    expect(toBranchParams(emptyBranchFilters).keys()).toEqual([]);
  });

  it('refuses a backwards date range', () => {
    expect(branchFilterError({ ...emptyBranchFilters, registeredFrom: '2026-12-02', registeredTo: '2026-12-01' })).toContain('تاریخ شروع');
    expect(branchFilterError(emptyBranchFilters)).toBeNull();
  });

  it('calls each review step on its own path', () => {
    const { api, backend } = setup();
    api.take('a/b').subscribe();
    backend.expectOne((r) => r.method === 'POST' && r.url === '/api/branch/requests/a%2Fb/lock').flush({});
    api.approve('1').subscribe();
    backend.expectOne('/api/branch/requests/1/approve').flush({});
    api.reject('1', 'r', 'why').subscribe();
    expect(backend.expectOne('/api/branch/requests/1/reject').request.body).toEqual({ reasonId: 'r', comment: 'why' });
    api.issue('1', 'G-1').subscribe();
    expect(backend.expectOne('/api/branch/requests/1/issue').request.body).toEqual({ guaranteeNumber: 'G-1' });
    api.abandon('1').subscribe();
    backend.expectOne('/api/branch/requests/1/abandon').flush({});
    api.completeRevocation('1').subscribe();
    backend.expectOne('/api/branch/requests/1/complete-revocation').flush({});
    api.forceRelease('1', 'away').subscribe();
    expect(backend.expectOne('/api/branch/requests/1/force-release').request.body).toEqual({ reason: 'away' });
    api.details('1').subscribe();
    backend.expectOne((r) => r.method === 'GET' && r.url === '/api/branch/requests/1').flush({});
    api.reasons('REVOCATION').subscribe();
    backend.expectOne('/api/branch/rejection-reasons?kind=REVOCATION').flush([]);
    api.list(emptyBranchFilters, 1, 20).subscribe();
    backend.expectOne('/api/branch/requests?page=0&size=20').flush({ items: [], total: 0 });
    api.agencies().subscribe();
    backend.expectOne('/api/branch/agencies').flush([]);
    api.exportCsv(emptyBranchFilters).subscribe();
    expect(backend.expectOne('/api/branch/requests/export').request.responseType).toBe('blob');
    backend.verify();
  });

  it('adds with POST and changes with PUT in the admin lists', () => {
    const { admin, backend } = setup();
    admin.agencies().subscribe();
    backend.expectOne('/api/admin/agencies').flush([]);
    admin.lookupAgency('10101234567').subscribe();
    const lookup = backend.expectOne((r) => r.url === '/api/admin/agencies/lookup');
    expect(lookup.request.params.get('nationalId')).toBe('10101234567');
    lookup.flush({});
    admin.registerAgency({ nationalId: '10101234567', mobile: null }).subscribe();
    expect(backend.expectOne('/api/admin/agencies').request.method).toBe('POST');
    admin.updateAgency('a1', { cif: '1', code: '0001', name: 'n', active: true }).subscribe();
    expect(backend.expectOne('/api/admin/agencies/a1').request.method).toBe('PUT');
    admin.reasons().subscribe();
    backend.expectOne('/api/admin/rejection-reasons').flush([]);
    admin.saveReason(null, { kind: 'ISSUANCE', text: 't', active: true, sortOrder: 0 }).subscribe();
    expect(backend.expectOne('/api/admin/rejection-reasons').request.method).toBe('POST');
    admin.saveReason('r1', { kind: 'ISSUANCE', text: 't', active: true, sortOrder: 0 }).subscribe();
    expect(backend.expectOne('/api/admin/rejection-reasons/r1').request.method).toBe('PUT');
    backend.verify();
  });
});
