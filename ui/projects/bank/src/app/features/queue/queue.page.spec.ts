import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { BankSessionStore } from '../../auth/bank-session.store';
import { BranchFilters, BranchRequestsApi, emptyBranchFilters } from '../../api/branch-requests.api';
import { QueuePage } from './queue.page';

function setup(kind?: string) {
  const sent: BranchFilters[] = [];
  const api = { list: (filters: BranchFilters) => (sent.push(filters), of({ items: [], total: 0, page: 0, size: 20 })) };
  TestBed.configureTestingModule({
    providers: [
      { provide: BranchRequestsApi, useValue: api },
      { provide: BankSessionStore, useValue: { user: signal(null) } },
      { provide: ActivatedRoute, useValue: { snapshot: { data: kind ? { kind } : {} } } },
    ],
  });
  TestBed.overrideComponent(QueuePage, { set: { template: '' } });
  const page = TestBed.createComponent(QueuePage).componentInstance;
  const query = (filters: BranchFilters) => ({ page: 1, pageSize: 20, sort: null, search: '', filters });
  return { page, sent, query };
}

describe('QueuePage', () => {
  it('is the revocation queue when the route says so, and sends the revocation statuses (UC-AZS-12, D73)', async () => {
    const { page, sent, query } = setup('REVOCATION');
    expect(page.queue.title).toContain('ابطال');
    expect(page.queue.statuses.map((s) => s.value)).toEqual(['REVOCATION_PENDING', 'REVOCATION_UNDER_ACTION', 'REVOKED']);
    await firstValueFrom(page.dataSource(query({ ...emptyBranchFilters, agency: ['0042'], name: 'x' })));
    expect(sent[0]).toMatchObject({ status: ['REVOCATION_PENDING', 'REVOCATION_UNDER_ACTION'], agency: [], name: '' });
  });

  it('is the issuance queue by default (UC-AZS-10), with the statuses picked in its filter', async () => {
    const { page, sent, query } = setup();
    expect(page.queue.title).toContain('صدور');
    await firstValueFrom(page.dataSource(query(emptyBranchFilters)));
    expect(sent[0].status).toEqual(['PENDING_BRANCH_REVIEW', 'UNDER_ACTION']);
    page.setFilter('status', ['ISSUED']);
    page.setFilter('trackingCode', null);
    page.apply();
    await firstValueFrom(page.dataSource(query(page.applied())));
    expect(sent[1]).toMatchObject({ status: ['ISSUED'], trackingCode: '' });
  });

  it('refuses a backwards date range and resets every filter', () => {
    const { page } = setup();
    page.setDate('registeredFrom', '2026-12-02');
    page.setDate('registeredTo', '2026-12-01');
    page.apply();
    expect(page.filterProblem()).toContain('تاریخ شروع');
    page.setFilter('status', null);
    expect(page.draft().status).toEqual([]);
    page.reset();
    expect(page.filterProblem()).toBe('');
    expect(page.applied()).toEqual(emptyBranchFilters);
  });

  it('opens a row in the review dialog and closes it', () => {
    const { page } = setup();
    page.open({ request: { id: 'r1' } });
    expect(page.reviewId()).toBe('r1');
    page.open({});
    expect(page.reviewId()).toBeNull();
    page.open({ request: { id: 'r2' } });
    page.closeReview();
    expect(page.reviewId()).toBeNull();
    page.changed(); // no grid rendered: nothing to reload
  });
});
