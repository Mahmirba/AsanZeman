import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { CustomerRequestDetails, CustomerRequestsApi, InquiryRun } from '../../../api/customer-requests.api';
import { CustomerRequestDialog, POLL_MILLISECONDS, termsParagraphs } from './customer-request.dialog';

const details = (status: string): CustomerRequestDetails => ({
  request: { id: 'r1', trackingCode: '0123', status: status as never, statusLabel: 'x', amount: 1000 },
  companions: [],
  collateral: [],
});
const running: InquiryRun = { runId: 'run1', status: 'RUNNING', inquiries: [] };
const finished = (decision: 'PROCEED' | 'BLOCKED' | 'REJECT'): InquiryRun => ({
  runId: 'run1', status: 'FINISHED', decision, inquiries: [{ type: 'SHAHKAR', result: 'PASSED' }],
});

function setup(api: Record<string, unknown>) {
  // the collateral step (shown after a passing run) reads the deposits; these tests are not about it
  TestBed.configureTestingModule({ providers: [{ provide: CustomerRequestsApi, useValue: { deposits: () => of([]), latestInquiryRun: () => of(null), terms: () => of({ issuanceFee: 1500000 }), ...api } }] });
  const fixture = TestBed.createComponent(CustomerRequestDialog);
  fixture.componentRef.setInput('requestId', 'r1');
  fixture.detectChanges();
  return fixture.componentInstance;
}

describe('CustomerRequestDialog', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('offers the inquiries only while the request waits for them', () => {
    expect(setup({ details: () => of(details('REGISTERED_AT_AGENCY')) }).inquirable()).toBe(true);
    TestBed.resetTestingModule();
    expect(setup({ details: () => of(details('ISSUED')) }).inquirable()).toBe(false);
  });

  it('starts a run, polls until it finishes, then stops asking', () => {
    const inquiryRun = vi.fn<(...args: unknown[]) => Observable<InquiryRun>>()
      .mockReturnValueOnce(of(running))
      .mockReturnValueOnce(of(finished('PROCEED')));
    const dialog = setup({ details: () => of(details('REGISTERED_AT_AGENCY')), startInquiries: () => of(running), inquiryRun });
    dialog.start();
    expect(dialog.running()).toBe(true);
    vi.advanceTimersByTime(POLL_MILLISECONDS);
    expect(dialog.running()).toBe(true);
    vi.advanceTimersByTime(POLL_MILLISECONDS);
    expect(dialog.finished()).toBe(true);
    expect(dialog.decision()).toBe('PROCEED');
    expect(dialog.rows().find((r) => r.type === 'SHAHKAR')?.result).toBe('PASSED');
    vi.advanceTimersByTime(POLL_MILLISECONDS * 5);
    expect(inquiryRun).toHaveBeenCalledTimes(2);
  });

  it('reloads the request and tells the list when the run rejected it', () => {
    let status = 'REGISTERED_AT_AGENCY';
    const detailsCall = vi.fn(() => of(details(status)));
    const dialog = setup({
      details: detailsCall,
      startInquiries: () => of(running),
      inquiryRun: () => {
        status = 'REJECTED';
        return of(finished('REJECT'));
      },
    });
    const changed = vi.fn();
    dialog.changed.subscribe(changed);
    dialog.start();
    vi.advanceTimersByTime(POLL_MILLISECONDS);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(detailsCall).toHaveBeenCalledTimes(2);
    expect(dialog.request()?.status).toBe('REJECTED');
    expect(dialog.inquirable()).toBe(false);
    // the inquiries stay open to show why, and the steps are not rebuilt by a loading state
    TestBed.tick();
    expect(dialog.openSteps()).toEqual(['inquiries']);
    expect(dialog.state()).toBe('ready');
  });

  it('does not tell the list anything when the run is only blocked', () => {
    const dialog = setup({ details: () => of(details('REGISTERED_AT_AGENCY')), startInquiries: () => of(finished('BLOCKED')) });
    const changed = vi.fn();
    dialog.changed.subscribe(changed);
    dialog.start();
    expect(dialog.message()).toContain('هیچ درخواستی رد نشده');
    expect(changed).not.toHaveBeenCalled();
  });

  it('shows the backend message when the run cannot start', () => {
    const error = new HttpErrorResponse({ status: 409, error: { detail: 'چند ثانیه دیگر دوباره تلاش کنید.' } });
    const dialog = setup({ details: () => of(details('REGISTERED_AT_AGENCY')), startInquiries: () => throwError(() => error) });
    dialog.start();
    expect(dialog.problem()).toBe('چند ثانیه دیگر دوباره تلاش کنید.');
    expect(dialog.running()).toBe(false);
  });

  it('after a blocked run, counts down the server wait and keeps «انجام دوبارهٔ استعلام» off until it is over', () => {
    const startInquiries = vi.fn(() => of({ ...finished('BLOCKED'), retryInSeconds: 3 }));
    const dialog = setup({ details: () => of(details('REGISTERED_AT_AGENCY')), startInquiries });
    expect(dialog.startLabel()).toBe('شروع استعلام');
    dialog.start();
    expect(dialog.waitSeconds()).toBe(3);
    expect(dialog.startLabel()).toBe('انجام دوبارهٔ استعلام (3 ثانیه)');
    dialog.start(); // refused here while the wait lasts
    expect(startInquiries).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(dialog.waitSeconds()).toBe(2);
    vi.advanceTimersByTime(2000);
    expect(dialog.waitSeconds()).toBe(0);
    expect(dialog.startLabel()).toBe('انجام دوبارهٔ استعلام');
    dialog.start();
    expect(startInquiries).toHaveBeenCalledTimes(2);
  });

  it('keeps the last results when a retry is refused', () => {
    const blocked = { ...finished('BLOCKED'), retryInSeconds: 0 };
    const refused = new HttpErrorResponse({ status: 429, error: { detail: 'لطفاً 20 ثانیه دیگر مجدداً تلاش کنید.' } });
    const dialog = setup({
      details: () => of(details('REGISTERED_AT_AGENCY')),
      latestInquiryRun: () => of(blocked),
      startInquiries: () => throwError(() => refused),
    });
    expect(dialog.waitSeconds()).toBe(0);
    dialog.start();
    expect(dialog.problem()).toBe('لطفاً 20 ثانیه دیگر مجدداً تلاش کنید.');
    expect(dialog.run()).toEqual(blocked);
    expect(dialog.rows().find((r) => r.type === 'SHAHKAR')?.result).toBe('PASSED');
  });

  it('stops the countdown when the dialog closes', () => {
    const dialog = setup({ details: () => of(details('REGISTERED_AT_AGENCY')), startInquiries: () => of({ ...finished('BLOCKED'), retryInSeconds: 30 }) });
    dialog.start();
    dialog.close();
    expect(dialog.waitSeconds()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(dialog.waitSeconds()).toBe(0);
  });

  it('moves on to the collateral once the inquiries passed, and shows the new status after sending', () => {
    let status = 'REGISTERED_AT_AGENCY';
    const detailsCall = vi.fn(() => of(details(status)));
    const dialog = setup({ details: detailsCall, startInquiries: () => of(finished('PROCEED')) });
    const changed = vi.fn();
    dialog.changed.subscribe(changed);
    expect(dialog.decision()).toBeNull();
    dialog.start();
    expect(dialog.decision()).toBe('PROCEED');
    status = 'PENDING_BRANCH_REVIEW';
    dialog.submitted({ status: 'PENDING_BRANCH_REVIEW', statusLabel: 'در انتظار بررسی شعبه' });
    expect(dialog.sent()?.status).toBe('PENDING_BRANCH_REVIEW');
    expect(dialog.request()?.status).toBe('PENDING_BRANCH_REVIEW');
    expect(dialog.inquirable()).toBe(false);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('opens the step the customer is on: inquiries, then the terms, then the collateral, and the facts once sent', () => {
    const dialog = setup({ details: () => of(details('REGISTERED_AT_AGENCY')), startInquiries: () => of(finished('PROCEED')) });
    const opened = () => {
      TestBed.tick();
      return dialog.openSteps();
    };
    expect(opened()).toEqual(['inquiries']);
    expect(dialog.inquiriesLabel()).toBe('۳. استعلام‌ها (انجام نشده)');
    expect(dialog.companionsLabel()).toBe('۲. همراهان');
    dialog.start();
    expect(opened()).toEqual(['terms']);
    expect(dialog.inquiriesLabel()).toBe('۳. استعلام‌ها (انجام شد)');
    expect(dialog.answered()).toBe(1);
    expect(dialog.termsLabel()).toBe('۴. شرایط و ضوابط');
    dialog.termsTicked.set(true);
    dialog.acceptTerms();
    expect(opened()).toEqual(['collateral']);
    expect(dialog.termsLabel()).toBe('۴. شرایط و ضوابط (پذیرفته شد)');
    dialog.submitted({ status: 'PENDING_BRANCH_REVIEW', statusLabel: 'در انتظار بررسی شعبه' });
    expect(dialog.continuing()).toBe(false);
    expect(opened()).toEqual(['facts']);
  });

  it('names the state of the inquiries in their step', () => {
    const states: [InquiryRun, string][] = [
      [running, 'در حال انجام'],
      [finished('REJECT'), 'رد شد'],
      [finished('BLOCKED'), 'نیاز به تلاش دوباره'],
      [{ runId: 'run1', status: 'STALE', inquiries: [] }, 'نیاز به تلاش دوباره'],
    ];
    for (const [run, state] of states) {
      TestBed.resetTestingModule();
      const dialog = setup({ details: () => of(details('ISSUED')), latestInquiryRun: () => of(run), inquiryRun: () => of(run) });
      expect(dialog.inquiriesLabel()).toBe(`۳. استعلام‌ها (${state})`);
      expect(dialog.openSteps()).toEqual([run.status === 'FINISHED' && run.decision === 'REJECT' ? 'inquiries' : 'facts']);
      dialog.close();
    }
  });

  it('shows the collateral the customer chose, read-only, once the request has gone on', () => {
    const chosen: CustomerRequestDetails = {
      ...details('UNDER_ACTION'),
      collateral: [
        { depositNumber: 'D-100', kind: 'CASH', priceClass: 'CHEAP', sharePercent: 20, factor: 1, allocated: 16000000, collateral: 16000000 },
        { depositNumber: 'D-300', kind: 'PLEDGE', priceClass: 'EXPENSIVE', sharePercent: 80, factor: 1.05, allocated: 64000000, collateral: 67200000 },
      ],
    };
    const dialog = setup({ details: () => of(chosen) });
    expect(dialog.continuing()).toBe(false);
    expect(dialog.collateral().map((c) => [c.deposit, c.kind])).toEqual([['D-100', 'وجه نقد'], ['D-300', 'توثیق سپرده']]);
    expect(dialog.collateral()[1].collateral).toBe(new Intl.NumberFormat('fa-IR').format(67200000));
    expect(dialog.collateralTotal()).toBe(new Intl.NumberFormat('fa-IR').format(83200000));
  });

  it('has no collateral to show before the customer chooses it', () => {
    expect(setup({ details: () => of(details('REGISTERED_AT_AGENCY')) }).collateral()).toEqual([]);
  });

  it('counts the companions in their step', () => {
    const withCompanions = { ...details('ISSUED'), companions: [{ fullName: 'الف', nationalCode: '1' }, { fullName: 'ب', nationalCode: '2' }] } as CustomerRequestDetails;
    expect(setup({ details: () => of(withCompanions) }).companionsLabel()).toBe('۲. همراهان (2 نفر)');
  });

  it('shows the latest run in every status, with its date', () => {
    const latest = { ...finished('PROCEED'), startedAtJalali: '1405/09/02 13:30:00', finishedAtJalali: '1405/09/02 13:30:08' };
    const dialog = setup({ details: () => of(details('ISSUED')), latestInquiryRun: () => of(latest) });
    expect(dialog.inquirable()).toBe(false);
    expect(dialog.run()?.finishedAtJalali).toBe('1405/09/02 13:30:08');
    expect(dialog.rows().find((r) => r.type === 'SHAHKAR')?.result).toBe('PASSED');
  });

  it('follows a latest run that is still going', () => {
    const inquiryRun = vi.fn(() => of(finished('BLOCKED')));
    const dialog = setup({ details: () => of(details('REGISTERED_AT_AGENCY')), latestInquiryRun: () => of(running), inquiryRun });
    expect(dialog.running()).toBe(true);
    vi.advanceTimersByTime(POLL_MILLISECONDS);
    expect(dialog.decision()).toBe('BLOCKED');
  });

  it('leaves the inquiries out when there is no run and the request does not wait for them', () => {
    const dialog = setup({ details: () => of(details('CANCELLED')), latestInquiryRun: () => throwError(() => new Error('x')) });
    expect(dialog.run()).toBeNull();
    expect(dialog.state()).toBe('ready');
  });

  it('states the issuance fee from the server in the terms', () => {
    const dialog = setup({ details: () => of(details('REGISTERED_AT_AGENCY')) });
    expect(dialog.fee()).toBe(1500000);
    expect(dialog.terms()[2]).toContain('معادل ۱٬۵۰۰٬۰۰۰ ریال است');
  });

  it('does not ask for the fee when the request does not wait for the customer', () => {
    const terms = vi.fn(() => of({ issuanceFee: 1 }));
    setup({ details: () => of(details('ISSUED')), terms });
    expect(terms).not.toHaveBeenCalled();
    expect(termsParagraphs(null)[2]).not.toContain('معادل');
  });

  it('stops polling when the dialog is closed', () => {
    const inquiryRun = vi.fn(() => of(running));
    const dialog = setup({ details: () => of(details('REGISTERED_AT_AGENCY')), startInquiries: () => of(running), inquiryRun });
    dialog.start();
    dialog.close();
    vi.advanceTimersByTime(POLL_MILLISECONDS * 4);
    expect(inquiryRun).not.toHaveBeenCalled();
  });

  it('drops a late answer for a request the dialog no longer shows', () => {
    const first = new Subject<CustomerRequestDetails>();
    const firstStart = new Subject<InquiryRun>();
    const second = { ...details('ISSUED'), request: { ...details('ISSUED').request, id: 'r2', trackingCode: '0456' } };
    TestBed.configureTestingModule({
      providers: [{
        provide: CustomerRequestsApi,
        useValue: {
          details: (id: string) => (id === 'r1' ? first : of(second)),
          latestInquiryRun: () => of(null),
          startInquiries: () => firstStart,
          terms: () => of({ issuanceFee: 1 }),
        },
      }],
    });
    const fixture = TestBed.createComponent(CustomerRequestDialog);
    fixture.componentRef.setInput('requestId', 'r1');
    fixture.detectChanges();
    const dialog = fixture.componentInstance;
    first.next(details('REGISTERED_AT_AGENCY'));
    dialog.start(); // the start of r1 is still on its way

    fixture.componentRef.setInput('requestId', 'r2');
    fixture.detectChanges();
    first.next(details('REGISTERED_AT_AGENCY'));
    firstStart.next(running);

    expect(dialog.request()?.trackingCode).toBe('0456');
    expect(dialog.run()).toBeNull();
    expect(dialog.running()).toBe(false);
  });

  it('when following a run fails, lets the customer pick it up again with «شروع استعلام»', () => {
    const lost = new HttpErrorResponse({ status: 0 });
    const inquiryRun = vi.fn<(...args: unknown[]) => Observable<InquiryRun>>()
      .mockReturnValueOnce(throwError(() => lost))
      .mockReturnValueOnce(of(finished('PROCEED')));
    const startInquiries = vi.fn(() => of(running));
    const dialog = setup({ details: () => of(details('REGISTERED_AT_AGENCY')), startInquiries, inquiryRun });
    dialog.start();
    vi.advanceTimersByTime(POLL_MILLISECONDS);

    expect(dialog.running()).toBe(false);
    expect(dialog.problem()).toContain('دریافت نتیجهٔ استعلام ممکن نشد');
    expect(dialog.startLabel()).toBe('شروع استعلام');

    // the server answers a start while the run goes on with that same run, which is then followed to its end
    dialog.start();
    expect(dialog.running()).toBe(true);
    vi.advanceTimersByTime(POLL_MILLISECONDS);
    expect(startInquiries).toHaveBeenCalledTimes(2);
    expect(dialog.decision()).toBe('PROCEED');
  });
});