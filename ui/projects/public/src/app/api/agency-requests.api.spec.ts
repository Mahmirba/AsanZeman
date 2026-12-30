import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AgencyRequestDetailsApi, AgencyRequestsApi, allStatuses, emptyFilters, filterError, statusOptions, statusesWithin, toParams } from './agency-requests.api';

describe('toParams', () => {
  it('drops blank filters and keeps only the paging', () => {
    expect(toParams(emptyFilters, { page: 1, size: 20 }).toString()).toBe('page=0&size=20');
  });

  it('counts pages from 0 for the API, whatever the grid sends', () => {
    expect(toParams(emptyFilters, { page: 3, size: 50 }).get('page')).toBe('2');
    expect(toParams(emptyFilters, { page: 0, size: 50 }).get('page')).toBe('0');
  });

  it('trims values and writes Latin digits', () => {
    const params = toParams({ ...emptyFilters, nationalCode: ' ۱۰۰۰۰۰۰۰۱۱ ', registeredFrom: '2026-11-29' });
    expect(params.get('nationalCode')).toBe('1000000011');
    expect(params.get('registeredFrom')).toBe('1405/09/08');
  });

  it('sends the statuses when chosen', () => {
    expect(toParams({ ...emptyFilters, status: 'ISSUED' }).getAll('status')).toEqual(['ISSUED']);
    expect(toParams(emptyFilters).has('status')).toBe(false);
    expect(toParams({ ...emptyFilters, status: ['ISSUED', 'REVOCATION_PENDING'] }).getAll('status')).toEqual(['ISSUED', 'REVOCATION_PENDING']);
  });

  it('sends name, tracking code and customer number', () => {
    const params = toParams({ ...emptyFilters, name: 'علی', trackingCode: '0123', customerNumber: '55511' });
    expect(params.get('name')).toBe('علی');
    expect(params.get('trackingCode')).toBe('0123');
    expect(params.get('customerNumber')).toBe('55511');
  });
});

describe('filterError', () => {  it('is null for empty filters, a single bound and a forward range', () => {    expect(filterError(emptyFilters)).toBeNull();    expect(filterError({ ...emptyFilters, registeredFrom: '2026-11-01' })).toBeNull();    expect(filterError({ ...emptyFilters, registeredFrom: '2026-11-01', registeredTo: '2026-11-01' })).toBeNull();    expect(filterError({ ...emptyFilters, registeredFrom: '2026-11-01', registeredTo: '2026-12-01' })).toBeNull();  });  it('names a backwards range in Persian', () => {    expect(filterError({ ...emptyFilters, registeredFrom: '2026-12-01', registeredTo: '2026-11-01' })).toContain('تاریخ');  });});describe('toParams dates', () => {  it('writes both bounds as Jalali days and ignores anything that is not a picker day', () => {    const params = toParams({ ...emptyFilters, registeredFrom: '2026-11-29', registeredTo: 'soon' });    expect(params.get('registeredFrom')).toBe('1405/09/08');    expect(params.has('registeredTo')).toBe(false);  });});

describe('status filter (D70)', () => {
  const page = ['UNDER_ACTION', 'ISSUED'] as const;

  it('labels the options as the server labels the statuses', () => {
    expect(allStatuses).toHaveLength(9);
    expect(statusOptions(page)).toEqual([
      { label: 'در حال اقدام', value: 'UNDER_ACTION' },
      { label: 'ضمانت‌نامه صادر شده', value: 'ISSUED' },
    ]);
  });

  it('never asks for a status outside the page; none picked means all of them', () => {
    expect(statusesWithin(page, ['CANCELLED', 'ISSUED'])).toEqual(['ISSUED']);
    expect(statusesWithin(page, ['CANCELLED'])).toEqual(page);
    expect(statusesWithin(page, 'ISSUED')).toEqual(['ISSUED']);
    expect(statusesWithin(page, undefined)).toEqual(page);
    expect(statusesWithin(page, '')).toEqual(page);
  });
});

describe('AgencyRequestsApi', () => {
  function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(AgencyRequestsApi), backend: TestBed.inject(HttpTestingController) };
  }

  it('lists a page of requests', () => {
    const { api, backend } = setup();
    let page: unknown;
    api.list({ ...emptyFilters, name: 'علی' }, 2, 10).subscribe((value) => (page = value));
    const request = backend.expectOne((r) => r.url === '/api/agency/requests');
    expect(request.request.params.get('page')).toBe('1');
    expect(request.request.params.get('size')).toBe('10');
    expect(request.request.params.get('name')).toBe('علی');
    request.flush({ items: [], total: 0, page: 1, size: 10 });
    expect(page).toEqual({ items: [], total: 0, page: 1, size: 10 });
    backend.verify();
  });

  it('exports the same search as a blob without paging', () => {
    const { api, backend } = setup();
    let blob: unknown;
    api.exportCsv({ ...emptyFilters, status: ['ISSUED'] }).subscribe((value) => (blob = value));
    const request = backend.expectOne((r) => r.url === '/api/agency/requests/export');
    expect(request.request.responseType).toBe('blob');
    expect(request.request.params.has('page')).toBe(false);
    expect(request.request.params.getAll('status')).toEqual(['ISSUED']);
    request.flush(new Blob(['x']));
    expect(blob).toBeInstanceOf(Blob);
    backend.verify();
  });
});

describe('AgencyRequestDetailsApi', () => {
  function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(AgencyRequestDetailsApi), backend: TestBed.inject(HttpTestingController) };
  }

  it('reads one request', () => {
    const { api, backend } = setup();
    let details: unknown;
    api.details('a/b').subscribe((value) => (details = value));
    const request = backend.expectOne('/api/agency/requests/a%2Fb');
    expect(request.request.method).toBe('GET');
    request.flush({ request: { id: 'x' }, companions: [] });
    expect(details).toEqual({ request: { id: 'x' }, companions: [] });
    backend.verify();
  });

  it('cancels a request, naming the action the user confirmed (D86)', () => {
    const { api, backend } = setup();
    let result: unknown;
    api.cancel('r1', 'cancel').subscribe((value) => (result = value));
    const request = backend.expectOne('/api/agency/requests/r1/cancel');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ action: 'CANCEL' });
    request.flush({ requestId: 'r1', outcome: 'CANCELLED', status: 'CANCELLED' });
    expect(result).toEqual({ requestId: 'r1', outcome: 'CANCELLED', status: 'CANCELLED' });
    backend.verify();
  });

  it('asks for a revocation with the REVOKE action', () => {
    const { api, backend } = setup();
    api.cancel('r1', 'revoke').subscribe();
    const request = backend.expectOne('/api/agency/requests/r1/cancel');
    expect(request.request.body).toEqual({ action: 'REVOKE' });
    request.flush({ requestId: 'r1', outcome: 'REVOCATION_REQUESTED', status: 'REVOCATION_PENDING' });
    backend.verify();
  });
});
