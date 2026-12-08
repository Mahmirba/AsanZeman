import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AgencyRequestDetailsApi, AgencyRequestFilters, AgencyRequestsApi, RequestSummary, emptyFilters } from '../../../api/agency-requests.api';
import { RevocationPage, outcomeText, revocationQuestion } from './revocation.page';

const issued: RequestSummary = { id: 'r1', trackingCode: 'T-1', type: 'ISSUANCE', status: 'ISSUED' };
const waiting: RequestSummary = { id: 'r2', trackingCode: 'T-2', type: 'ISSUANCE', status: 'PENDING_BRANCH_REVIEW' };
const rejected: RequestSummary = { id: 'r3', trackingCode: 'T-3', type: 'ISSUANCE', status: 'REJECTED' };
const inAction: RequestSummary = { id: 'r4', trackingCode: 'T-4', type: 'ISSUANCE', status: 'UNDER_ACTION' };
const inReview: RequestSummary = { id: 'r5', trackingCode: 'T-5', type: 'ISSUANCE', status: 'UNDER_REVIEW' };

function setup(cancel: (id: string) => unknown = () => of({ requestId: 'v1', outcome: 'REVOCATION_REQUESTED' })) {
  const sent: AgencyRequestFilters[] = [];
  const cancelled: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: AgencyRequestsApi, useValue: { list: (f: AgencyRequestFilters) => (sent.push(f), of({ items: [issued], total: 1 })) } },
      { provide: AgencyRequestDetailsApi, useValue: { cancel: (id: string) => (cancelled.push(id), cancel(id)) } },
    ],
  });
  TestBed.overrideComponent(RevocationPage, { set: { template: '' } });
  const page = TestBed.createComponent(RevocationPage).componentInstance;
  return { page, sent, cancelled };
}

describe('RevocationPage (UC-AZS-11)', () => {
  it('lists only issuance requests: «انصراف» until issued, «ابطال» once issued, nothing in review (D64)', async () => {
    const { page, sent } = setup();
    const result = await firstValueFrom(page.dataSource({ page: 1, pageSize: 20, sort: null, search: '', filters: { ...emptyFilters, type: 'REVOCATION' } }));
    expect(result.rows).toEqual([issued]);
    expect(sent[0].type).toBe('ISSUANCE');
    const rows = [issued, waiting, inAction, inReview, rejected];
    const withdraw = page.rowActions[0].visible as (row: RequestSummary) => boolean;
    const revoke = page.rowActions[1].visible as (row: RequestSummary) => boolean;
    expect(page.rowActions.map((a) => a.label)).toEqual(['ثبت درخواست انصراف', 'ثبت درخواست ابطال', 'مشاهده جزئیات']);
    expect(rows.map(withdraw)).toEqual([false, true, true, false, false]);
    expect(rows.map(revoke)).toEqual([true, false, false, false, false]);
    expect((page.rowActions[0].ariaLabel as (row: RequestSummary) => string)(waiting)).toBe('ثبت درخواست انصراف برای T-2');
    expect(page.columns.some((c) => c.id === 'type')).toBe(false);
  });

  it('asks the SRS question, and «خیر» sends nothing', () => {
    const { page, cancelled } = setup();
    expect(page.askingTitle()).toBe('');
    page.rowActions[1].handler?.(issued);
    expect(page.question()).toContain('به شماره T-1 اطمینان دارید؟');
    expect(page.askingTitle()).toBe('ثبت درخواست ابطال');
    page.dismiss();
    page.rowActions[0].handler?.(inAction);
    expect(page.askingTitle()).toBe('ثبت درخواست انصراف');
    page.dismiss();
    expect(page.asking()).toBeNull();
    expect(page.question()).toBe('');
    page.confirm();
    expect(cancelled).toEqual([]);
  });

  it('sends the revocation on «تایید و ارسال» and says what happened', () => {
    const { page, cancelled } = setup();
    page.ask(issued);
    page.confirm();
    expect(cancelled).toEqual(['r1']);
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
    page.rowActions[2].handler?.(issued);
    expect(page.detailsId()).toBe('r1');
    page.showRequest('v1');
    expect(page.detailsId()).toBe('v1');
    page.closeDetails();
    expect(page.detailsId()).toBeNull();
    page.changed();
  });
});

describe('revocation texts', () => {
  it('asks about a withdrawal before the issue and about a revocation after it', () => {
    expect(revocationQuestion(waiting)).toContain('ثبت درخواست انصراف');
    expect(revocationQuestion(inAction)).toContain('لغو');
    expect(revocationQuestion(issued)).not.toContain('لغو');
    expect(outcomeText({ outcome: 'CANCELLED' }, waiting)).toContain('لغو شد');
    expect(outcomeText({ outcome: 'REVOCATION_REQUESTED' }, issued)).toContain('ابطال');
  });
});
