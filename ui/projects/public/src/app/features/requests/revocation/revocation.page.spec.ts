import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { AgencyRequestFilters, AgencyRequestsApi, RequestSummary, emptyFilters } from '../../../api/agency-requests.api';
import { RevocationPage } from './revocation.page';

const revocation: RequestSummary = { id: 'v1', trackingCode: 'T-9', type: 'REVOCATION', status: 'PENDING_BRANCH_REVIEW' };

function setup() {
  const sent: AgencyRequestFilters[] = [];
  TestBed.configureTestingModule({
    providers: [{ provide: AgencyRequestsApi, useValue: { list: (f: AgencyRequestFilters) => (sent.push(f), of({ items: [revocation], total: 1 })) } }],
  });
  TestBed.overrideComponent(RevocationPage, { set: { template: '' } });
  const page = TestBed.createComponent(RevocationPage).componentInstance;
  return { page, sent };
}

describe('RevocationPage (UC-AZS-11, D66)', () => {
  it('lists only revocation requests, without a type column, each with its details only', async () => {
    const { page, sent } = setup();
    const result = await firstValueFrom(page.dataSource({ page: 1, pageSize: 20, sort: null, search: '', filters: { ...emptyFilters, type: 'ISSUANCE' } }));
    expect(result.rows).toEqual([revocation]);
    expect(sent[0].type).toBe('REVOCATION');
    expect(page.columns.some((c) => c.id === 'type')).toBe(false);
    expect(page.rowActions.map((a) => a.label)).toEqual(['مشاهده جزئیات']);
    expect((page.rowActions[0].ariaLabel as (row: RequestSummary) => string)(revocation)).toBe('مشاهده جزئیات T-9');
  });

  it('keeps and resets filters, and opens details', () => {
    const { page } = setup();
    page.setFilter('trackingCode', 'T');
    page.setFilter('customerNumber', null);
    page.setDate('registeredFrom', '2026-12-02');
    page.setDate('registeredTo', '2026-12-01');
    page.apply();
    expect(page.filterProblem()).toContain('تاریخ');
    page.setDate('registeredTo', '');
    page.apply();
    expect(page.applied().trackingCode).toBe('T');
    page.reset();
    expect(page.applied()).toEqual(emptyFilters);
    page.rowActions[0].handler?.(revocation);
    expect(page.detailsId()).toBe('v1');
    page.showRequest('v2');
    expect(page.detailsId()).toBe('v2');
    page.closeDetails();
    expect(page.detailsId()).toBeNull();
    page.changed();
  });
});
