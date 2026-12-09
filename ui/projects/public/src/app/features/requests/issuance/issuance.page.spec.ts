import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AgencyRequestDetailsApi, AgencyRequestFilters, AgencyRequestsApi, RequestSummary, emptyFilters } from '../../../api/agency-requests.api';
import { IssuancePage, outcomeText, revocationQuestion } from './issuance.page';

const registered: RequestSummary = { id: 'r0', trackingCode: 'T-0', type: 'ISSUANCE', status: 'REGISTERED_AT_AGENCY' };
const issued: RequestSummary = { id: 'r1', trackingCode: 'T-1', type: 'ISSUANCE', status: 'ISSUED' };
const waiting: RequestSummary = { id: 'r2', trackingCode: 'T-2', type: 'ISSUANCE', status: 'PENDING_BRANCH_REVIEW' };
const rejected: RequestSummary = { id: 'r3', trackingCode: 'T-3', type: 'ISSUANCE', status: 'REJECTED' };
const inAction: RequestSummary = { id: 'r4', trackingCode: 'T-4', type: 'ISSUANCE', status: 'UNDER_ACTION' };
const pending: RequestSummary = { id: 'r6', trackingCode: 'T-6', type: 'ISSUANCE', status: 'REVOCATION_PENDING' };

function setup(cancel: (id: string) => unknown = () => of({ requestId: 'v1', outcome: 'REVOCATION_REQUESTED' })) {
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

const visible = (page: IssuancePage, id: string) => page.rowActions.find((a) => a.id === id)?.visible as (row: RequestSummary) => boolean;
const action = (page: IssuancePage, id: string) => page.rowActions.find((a) => a.id === id)!;

describe('IssuancePage (UC-AZS-8, D66)', () => {
  it('lists only issuance requests, without a type column or those waiting for their revocation', async () => {
    const { page, sent } = setup();
    const result = await firstValueFrom(page.dataSource({ page: 1, pageSize: 20, sort: null, search: '', filters: { ...emptyFilters, type: 'REVOCATION' } }));
    expect(result.rows).toEqual([issued]);
    expect(sent[0].type).toBe('ISSUANCE');
    expect(sent[0].status).toEqual(['REGISTERED_AT_AGENCY', 'PENDING_BRANCH_REVIEW', 'UNDER_ACTION', 'ISSUED', 'REJECTED', 'CANCELLED', 'REVOKED']);
    expect(page.columns.some((c) => c.id === 'type')).toBe(false);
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

  it('offers «انصراف» until a branch user takes it and «ابطال» after, and nothing else', () => {
    const { page } = setup();
    const rows = [registered, waiting, inAction, issued, pending, rejected];
    expect(page.rowActions.map((a) => a.label)).toEqual(['ثبت درخواست انصراف', 'ثبت درخواست ابطال', 'مشاهده جزئیات']);
    expect(rows.map(visible(page, 'cancel'))).toEqual([true, true, false, false, false, false]);
    expect(rows.map(visible(page, 'revoke'))).toEqual([false, false, true, true, false, false]);
    expect((action(page, 'revoke').ariaLabel as (row: RequestSummary) => string)(issued)).toBe('ثبت درخواست ابطال برای T-1');
    expect((action(page, 'cancel').ariaLabel as (row: RequestSummary) => string)(waiting)).toBe('ثبت درخواست انصراف برای T-2');
  });

  it('asks the SRS question for a revocation, and «خیر» sends nothing', () => {
    const { page, cancelled } = setup();
    action(page, 'revoke').handler?.(inAction);
    expect(page.confirmTitle()).toBe('ثبت درخواست ابطال');
    expect(page.question()).toContain('به شماره T-4 اطمینان دارید؟');
    expect(page.confirmLabel()).toBe('تایید و ارسال');
    page.dismiss();
    expect(page.asking()).toBeNull();
    expect(page.question()).toBe('');
    expect(page.confirmTitle()).toBe('');
    page.confirm();
    expect(cancelled).toEqual([]);
  });

  it('withdraws on «ثبت درخواست انصراف» and says what happened', () => {
    const { page, cancelled } = setup(() => of({ requestId: 'r2', outcome: 'CANCELLED' }));
    action(page, 'cancel').handler?.(waiting);
    expect(page.confirmTitle()).toBe('ثبت درخواست انصراف');
    expect(page.question()).toContain('لغو');
    expect(page.confirmLabel()).toBe('ثبت درخواست انصراف');
    page.confirm();
    expect(cancelled).toEqual(['r2']);
    expect(page.done()).toContain('لغو شد');
    expect(page.asking()).toBeNull();
  });

  it('sends the revocation on «تایید و ارسال» and says what happened', () => {
    const { page, cancelled } = setup();
    page.ask(issued, 'revoke');
    page.confirm();
    expect(cancelled).toEqual(['r1']);
    expect(page.done()).toContain('در انتظار بررسی شعبه');
  });

  it('shows the server message when it refuses', () => {
    const { page } = setup(() => throwError(() => new HttpErrorResponse({ status: 409, error: { detail: 'درخواست ابطال قبلاً ثبت شده است.' } })));
    page.ask(issued, 'revoke');
    page.confirm();
    expect(page.problem()).toBe('درخواست ابطال قبلاً ثبت شده است.');
    page.ask(issued, 'revoke');
    expect(page.problem()).toBe('');
    TestBed.resetTestingModule();
    const silent = setup(() => throwError(() => new Error('x'))).page;
    silent.ask(waiting, 'cancel');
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
    expect(page.applied()).toEqual(emptyFilters);
    action(page, 'view').handler?.(issued);
    expect(page.detailsId()).toBe('r1');
    page.showRequest('v1');
    expect(page.detailsId()).toBe('v1');
    page.closeDetails();
    expect(page.detailsId()).toBeNull();
    page.changed();
  });
});

describe('issuance page texts', () => {
  it('asks the SRS revocation question and says what happened', () => {
    expect(revocationQuestion(issued)).toContain('ثبت درخواست ابطال ضمانت‌نامه به شماره T-1');
    expect(outcomeText({ outcome: 'CANCELLED' }, waiting)).toContain('لغو شد');
    expect(outcomeText({ outcome: 'REVOCATION_REQUESTED' }, issued)).toContain('ابطال');
  });
});
