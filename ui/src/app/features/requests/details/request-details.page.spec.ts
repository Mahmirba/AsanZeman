import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, NEVER, of, throwError } from 'rxjs';
import { AgencyRequestDetailsApi, RequestDetails } from '../../../api/agency-requests.api';
import { RequestDetailsPage } from './request-details.page';

const issued: RequestDetails = {
  request: { id: 'r1', trackingCode: '0123', type: 'ISSUANCE', status: 'ISSUED', statusLabel: 'صادر شده', amount: 5000000 },
  companions: [{ fullName: 'Sara', nationalCode: '1000000028' }],
};
const pending: RequestDetails = { request: { ...issued.request, status: 'PENDING_BRANCH_REVIEW' }, companions: [] };

function setup(api: Partial<AgencyRequestDetailsApi>, id = 'r1') {
  const params = new BehaviorSubject(convertToParamMap({ id }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AgencyRequestDetailsApi, useValue: api },
      { provide: ActivatedRoute, useValue: { paramMap: params } },
    ],
  });
  return { page: TestBed.runInInjectionContext(() => new RequestDetailsPage()), params };
}

describe('RequestDetailsPage loading', () => {
  it('shows the request and its companions', () => {
    const details = vi.fn().mockReturnValue(of(issued));
    const { page } = setup({ details });
    expect(details).toHaveBeenCalledWith('r1');
    expect(page.state()).toBe('ready');
    expect(page.request()?.trackingCode).toBe('0123');
    expect(page.companions()).toHaveLength(1);
    expect(page.amount()).toBe(new Intl.NumberFormat('fa-IR').format(5000000));
    expect(page.variant()).toBe('success');
  });

  it('is loading until the answer comes', () => {
    const { page } = setup({ details: () => NEVER });
    expect(page.state()).toBe('loading');
    expect(page.request()).toBeNull();
    expect(page.amount()).toBe('');
    expect(page.action()).toBeNull();
    expect(page.texts()).toBeNull();
  });

  it('says not found for a 404 (another agency\'s request looks the same)', () => {
    const { page } = setup({ details: () => throwError(() => new HttpErrorResponse({ status: 404 })) });
    expect(page.state()).toBe('not-found');
  });

  it('says error for any other failure and can retry', () => {
    const details = vi.fn().mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 }))).mockReturnValue(of(issued));
    const { page } = setup({ details });
    expect(page.state()).toBe('error');
    page.load();
    expect(page.state()).toBe('ready');
  });

  it('loads the other request when the route id changes', () => {
    const details = vi.fn().mockReturnValue(of(issued));
    const { page, params } = setup({ details });
    page.outcome.set({ outcome: 'CANCELLED' });
    params.next(convertToParamMap({ id: 'r2' }));
    expect(details).toHaveBeenLastCalledWith('r2');
    expect(page.outcome()).toBeNull();
  });

  it('loads an empty id when the route has none', () => {
    const details = vi.fn().mockReturnValue(of(issued));
    const { params } = setup({ details });
    params.next(convertToParamMap({}));
    expect(details).toHaveBeenLastCalledWith('');
  });
});

describe('RequestDetailsPage cancel and revoke', () => {
  it('offers a revocation for an issued request and a cancel for a pending one', () => {
    expect(setup({ details: () => of(issued) }).page.texts()?.button).toBe('ثبت درخواست ابطال');
    TestBed.resetTestingModule();
    expect(setup({ details: () => of(pending) }).page.texts()?.button).toBe('لغو درخواست');
  });

  it('asks first and closes the dialog on dismiss', () => {
    const { page } = setup({ details: () => of(pending) });
    page.ask();
    expect(page.confirmOpen()).toBe(true);
    page.dismiss();
    expect(page.confirmOpen()).toBe(false);
  });

  it('cancels, reloads and reports the outcome', () => {
    const details = vi.fn().mockReturnValueOnce(of(pending)).mockReturnValue(of({ request: { ...pending.request, status: 'CANCELLED' }, companions: [] }));
    const cancel = vi.fn().mockReturnValue(of({ requestId: 'r1', outcome: 'CANCELLED', status: 'CANCELLED' }));
    const { page } = setup({ details, cancel });
    page.ask();
    page.confirm();
    expect(cancel).toHaveBeenCalledWith('r1');
    expect(page.outcome()?.outcome).toBe('CANCELLED');
    expect(page.confirmOpen()).toBe(false);
    expect(page.working()).toBe(false);
    expect(details).toHaveBeenCalledTimes(2);
    expect(page.texts()).toBeNull();
  });

  it('reports a revocation request with its own id', () => {
    const cancel = vi.fn().mockReturnValue(of({ requestId: 'rev9', outcome: 'REVOCATION_REQUESTED', status: 'PENDING_BRANCH_REVIEW' }));
    const { page } = setup({ details: () => of(issued), cancel });
    page.confirm();
    expect(page.outcome()).toEqual({ requestId: 'rev9', outcome: 'REVOCATION_REQUESTED', status: 'PENDING_BRANCH_REVIEW' });
  });

  it('shows the backend message for a refusal and reloads on a conflict', () => {
    const details = vi.fn().mockReturnValue(of(issued));
    const cancel = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { detail: 'درخواست ابطال قبلاً ثبت شده است.' } })));
    const { page } = setup({ details, cancel });
    page.confirm();
    expect(page.problem()).toBe('درخواست ابطال قبلاً ثبت شده است.');
    expect(details).toHaveBeenCalledTimes(2);
    expect(page.working()).toBe(false);
    expect(page.confirmOpen()).toBe(false);
  });

  it('shows a generic message for other failures without reloading', () => {
    const details = vi.fn().mockReturnValue(of(issued));
    const cancel = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    const { page } = setup({ details, cancel });
    page.confirm();
    expect(page.problem()).toContain('ممکن نشد');
    expect(details).toHaveBeenCalledTimes(1);
  });

  it('ignores a second confirm while one is running and cannot be dismissed meanwhile', () => {
    const cancel = vi.fn().mockReturnValue(NEVER);
    const { page } = setup({ details: () => of(issued), cancel });
    page.ask();
    page.confirm();
    page.confirm();
    page.dismiss();
    expect(cancel).toHaveBeenCalledOnce();
    expect(page.working()).toBe(true);
    expect(page.confirmOpen()).toBe(true);
  });
});
