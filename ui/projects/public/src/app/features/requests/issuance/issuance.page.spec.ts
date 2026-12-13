import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AgencyRequestDetailsApi, AgencyRequestFilters, AgencyRequestsApi, RequestSummary, emptyFilters } from '../../../api/agency-requests.api';
import { IssuancePage } from './issuance.page';

const registered: RequestSummary = { id: 'r0', trackingCode: 'T-0', type: 'ISSUANCE', status: 'REGISTERED_AT_AGENCY' };
const issued: RequestSummary = { id: 'r1', trackingCode: 'T-1', type: 'ISSUANCE', status: 'ISSUED' };
const waiting: RequestSummary = { id: 'r2', trackingCode: 'T-2', type: 'ISSUANCE', status: 'PENDING_BRANCH_REVIEW' };
const rejected: RequestSummary = { id: 'r3', trackingCode: 'T-3', type: 'ISSUANCE', status: 'REJECTED' };
const inAction: RequestSummary = { id: 'r4', trackingCode: 'T-4', type: 'ISSUANCE', status: 'UNDER_ACTION' };

function setup(cancel: (id: string) => unknown = () => of({ requestId: 'r2', outcome: 'CANCELLED' })) {
  const sent: AgencyRequestFilters[] = [];
  const cancelled: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: AgencyRequestsApi, useValue: { list: (f: AgencyRequestFilters) => (sent.push(f), of({ items: [issued], total: 1 })) } },
      { provide: AgencyRequestDetailsApi, useValue: { cancel: (id: string) => (cancelled.push(id), cancel(id)) } },
    ],
  });
  TestBed.overrideComponent(IssuancePage, { set: { template: '' } });
  const page = TestBed.createComponent(IssuancePage).componentInstance;
  return { page, sent, cancelled };
}

const action = (page: IssuancePage, id: string) => page.rowActions.find((a) => a.id === id)!;

describe('IssuancePage (UC-AZS-8, D66, D69)', () => {
  it('lists issuance requests, leaving out withdrawn ones and those waiting for their revocation', async () => {
    const { page, sent } = setup();
    const result = await firstValueFrom(page.dataSource({ page: 1, pageSize: 20, sort: null, search: '', filters: { ...emptyFilters, type: 'REVOCATION' } }));
    expect(result.rows).toEqual([issued]);
    expect(sent[0].type).toBe('ISSUANCE');
    expect(sent[0].status).toEqual(['REGISTERED_AT_AGENCY', 'PENDING_BRANCH_REVIEW', 'UNDER_ACTION', 'ISSUED', 'REJECTED', 'REVOKED']);
    expect(page.columns.some((c) => c.id === 'type')).toBe(false);
  });

  it('filters by the page statuses only (D70)', async () => {
    const { page, sent } = setup();
    expect(page.statusOptions.map((o) => o.value)).toEqual(['REGISTERED_AT_AGENCY', 'PENDING_BRANCH_REVIEW', 'UNDER_ACTION', 'ISSUED', 'REJECTED', 'REVOKED']);
    page.setStatuses(['REJECTED', 'CANCELLED']);
    page.apply();
    await firstValueFrom(page.dataSource({ page: 1, pageSize: 20, sort: null, search: '', filters: page.applied() }));
    expect(sent[0].status).toEqual(['REJECTED']);
    page.setStatuses('ISSUED');
    expect(page.draft().status).toEqual([]);
  });

  it('opens the registration form only from «ثبت درخواست جدید»', () => {
    const { page } = setup();
    expect(page.registerOpen()).toBe(false);
    expect(page.toolbarActions.map((a) => a.label)).toEqual(['ثبت درخواست جدید']);
    page.toolbarActions[0].handler?.();
    expect(page.registerOpen()).toBe(true);
    page.closeRegister();
    expect(page.registerOpen()).toBe(false);
  });

  it('offers «انصراف» until a branch user takes the request, and no revocation', () => {
    const { page } = setup();
    const visible = action(page, 'cancel').visible as (row: RequestSummary) => boolean;
    expect(page.rowActions.map((a) => a.label)).toEqual(['ثبت درخواست انصراف', 'مشاهده جزئیات']);
    expect([registered, waiting, inAction, issued, rejected].map(visible)).toEqual([true, true, false, false, false]);
    expect((action(page, 'cancel').ariaLabel as (row: RequestSummary) => string)(waiting)).toBe('ثبت درخواست انصراف برای T-2');
  });

  it('withdraws on «ثبت درخواست انصراف» and says what happened; «خیر» sends nothing', () => {
    const { page, cancelled } = setup();
    action(page, 'cancel').handler?.(registered);
    expect(page.asking()).toBe(registered);
    page.dismiss();
    page.confirm();
    expect(cancelled).toEqual([]);
    page.ask(waiting);
    expect(page.cancelTexts.title).toBe('ثبت درخواست انصراف');
    page.confirm();
    expect(cancelled).toEqual(['r2']);
    expect(page.done()).toContain('T-2 لغو شد');
    expect(page.asking()).toBeNull();
  });

  it('shows the server message when it refuses', () => {
    const { page } = setup(() => throwError(() => new HttpErrorResponse({ status: 409, error: { detail: 'شعبه روی این درخواست اقدام کرده است.' } })));
    page.ask(waiting);
    page.confirm();
    expect(page.problem()).toBe('شعبه روی این درخواست اقدام کرده است.');
    page.ask(waiting);
    expect(page.problem()).toBe('');
    TestBed.resetTestingModule();
    const silent = setup(() => throwError(() => new Error('x'))).page;
    silent.ask(waiting);
    silent.confirm();
    expect(silent.problem()).toContain('بعداً');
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
    expect(page.applied()).toEqual({ ...emptyFilters, status: [] });
    action(page, 'view').handler?.(issued);
    expect(page.detailsId()).toBe('r1');
    page.showRequest('v1');
    expect(page.detailsId()).toBe('v1');
    page.closeDetails();
    expect(page.detailsId()).toBeNull();
    page.changed();
  });
});
