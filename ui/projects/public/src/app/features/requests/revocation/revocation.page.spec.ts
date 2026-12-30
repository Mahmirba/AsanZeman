import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AgencyRequestDetailsApi, AgencyRequestFilters, AgencyRequestsApi, RequestSummary, emptyFilters } from '../../../api/agency-requests.api';
import { RevocationPage, revocationQuestion } from './revocation.page';

const inAction: RequestSummary = { id: 'r4', trackingCode: 'T-4', status: 'UNDER_ACTION' };
const issued: RequestSummary = { id: 'r1', trackingCode: 'T-1', status: 'ISSUED' };
const pending: RequestSummary = { id: 'r6', trackingCode: 'T-6', status: 'REVOCATION_PENDING' };
const revoked: RequestSummary = { id: 'r7', trackingCode: 'T-7', status: 'REVOKED' };
const inRevocation: RequestSummary = { id: 'r8', trackingCode: 'T-8', status: 'REVOCATION_UNDER_ACTION' };
const ALL = ['ISSUED', 'REVOCATION_PENDING', 'REVOCATION_UNDER_ACTION', 'REVOKED'];

function setup(cancel: (id: string) => unknown = () => of({ requestId: 'v1', outcome: 'REVOCATION_REQUESTED' })) {
  const sent: AgencyRequestFilters[] = [];
  const cancelled: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: AgencyRequestsApi, useValue: { list: (f: AgencyRequestFilters) => (sent.push(f), of({ items: [issued], total: 1 })) } },
      { provide: AgencyRequestDetailsApi, useValue: { cancel: (id: string, act: string) => (cancelled.push(`${id}:${act}`), cancel(id)) } },
    ],
  });
  TestBed.overrideComponent(RevocationPage, { set: { template: '' } });
  const page = TestBed.createComponent(RevocationPage).componentInstance;
  return { page, sent, cancelled };
}

const action = (page: RevocationPage, id: string) => page.rowActions.find((a) => a.id === id)!;

describe('RevocationPage (UC-AZS-11, D69, D73)', () => {
  it('lists the agency guarantees: issued, on their revocation stage or revoked, never one in action', async () => {
    const { page, sent } = setup();
    const query = { page: 1, pageSize: 20, sort: null, search: '' };
    const result = await firstValueFrom(page.dataSource({ ...query, filters: { ...emptyFilters, status: ['UNDER_ACTION'] } }));
    expect(result.rows).toEqual([issued]);
    expect(sent[0].status).toEqual(ALL);
    await firstValueFrom(page.dataSource({ ...query, filters: { ...emptyFilters, status: ['ISSUED'] } }));
    expect(sent[1].status).toEqual(['ISSUED']);
    expect(page.columns.some((c) => c.id === 'type')).toBe(false);
    expect(page.statusOptions.map((o) => o.value)).toEqual(ALL);
  });

  it('offers «ثبت درخواست ابطال» only when issued, and the details on every row', () => {
    const { page } = setup();
    const visible = action(page, 'revoke').visible as (row: RequestSummary) => boolean;
    expect(page.rowActions.map((a) => a.label)).toEqual(['ثبت درخواست ابطال', 'مشاهده جزئیات']);
    expect([inAction, issued, pending, inRevocation, revoked].map(visible)).toEqual([false, true, false, false, false]);
    expect((action(page, 'revoke').ariaLabel as (row: RequestSummary) => string)(issued)).toBe('ثبت درخواست ابطال برای T-1');
    expect((action(page, 'view').ariaLabel as (row: RequestSummary) => string)(issued)).toBe('مشاهده جزئیات T-1');
  });

  it('asks the SRS question, «خیر» sends nothing, «تایید و ارسال» sends the revocation', () => {
    const { page, cancelled } = setup();
    expect(revocationQuestion(issued)).toContain('ثبت درخواست ابطال ضمانت‌نامه به شماره T-1');
    action(page, 'revoke').handler?.(inAction);
    expect(page.question()).toContain('به شماره T-4 اطمینان دارید؟');
    expect(page.confirmTitle).toBe('ثبت درخواست ابطال');
    page.dismiss();
    expect(page.question()).toBe('');
    page.confirm();
    expect(cancelled).toEqual([]);
    page.ask(issued);
    page.confirm();
    expect(cancelled).toEqual(['r1:revoke']);
    expect(page.done()).toContain('در انتظار بررسی شعبه');
    expect(page.asking()).toBeNull();
  });

  it('shows the server message when it refuses', () => {
    const { page } = setup(() => throwError(() => new HttpErrorResponse({ status: 409, error: { detail: 'درخواست ابطال قبلاً ثبت شده است.' } })));
    page.ask(issued);
    page.confirm();
    expect(page.problem()).toBe('درخواست ابطال قبلاً ثبت شده است.');
    page.ask(issued);
    expect(page.problem()).toBe('');
    TestBed.resetTestingModule();
    const silent = setup(() => throwError(() => new Error('x'))).page;
    silent.ask(issued);
    silent.confirm();
    expect(silent.problem()).toContain('بعداً');
  });

  it('keeps and resets filters, and opens details', () => {
    const { page } = setup();
    page.setFilter('trackingCode', 'T');
    page.setFilter('customerNumber', null);
    page.setStatuses(['ISSUED']);
    page.setStatuses('x');
    expect(page.draft().status).toEqual([]);
    page.setStatuses(['REVOKED']);
    page.setDate('registeredFrom', '2026-12-02');
    page.setDate('registeredTo', '2026-12-01');
    page.apply();
    expect(page.filterProblem()).toContain('تاریخ');
    page.setDate('registeredTo', '');
    page.apply();
    expect(page.applied().trackingCode).toBe('T');
    expect(page.applied().status).toEqual(['REVOKED']);
    page.reset();
    expect(page.applied()).toEqual({ ...emptyFilters, status: [] });
    action(page, 'view').handler?.(issued);
    expect(page.detailsId()).toBe('r1');
    page.closeDetails();
    expect(page.detailsId()).toBeNull();
    page.changed();
  });
});
