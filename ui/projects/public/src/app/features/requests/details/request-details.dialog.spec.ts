import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';
import { AgencyRequestDetailsApi, RequestDetails } from '../../../api/agency-requests.api';
import { RequestDetailsDialog } from './request-details.dialog';

const issued: RequestDetails = {
  request: { id: 'r1', trackingCode: '0123', status: 'ISSUED', statusLabel: 'صادر شده', amount: 5000000 },
  companions: [{ fullName: 'Sara', nationalCode: '1000000028' }],
  inquiries: [],
};
const pending: RequestDetails = { request: { ...issued.request, status: 'PENDING_BRANCH_REVIEW' }, companions: [], inquiries: [] };

/** The dialog with a request id set, as the list does; `detectChanges` runs the effect that loads it. */
function setup(api: Partial<AgencyRequestDetailsApi>, id: string | null = 'r1') {
  TestBed.configureTestingModule({ providers: [{ provide: AgencyRequestDetailsApi, useValue: api }] });
  const fixture = TestBed.createComponent(RequestDetailsDialog);
  fixture.componentRef.setInput('requestId', id);
  fixture.detectChanges();
  return { fixture, dialog: fixture.componentInstance };
}

describe('RequestDetailsDialog loading', () => {
  it('is closed and loads nothing without a request id', () => {
    const details = vi.fn();
    const { dialog } = setup({ details }, null);
    expect(dialog.open()).toBe(false);
    expect(details).not.toHaveBeenCalled();
  });

  it('opens, loads and shows the request and its companions', () => {
    const details = vi.fn().mockReturnValue(of(issued));
    const { dialog } = setup({ details });
    expect(dialog.open()).toBe(true);
    expect(details).toHaveBeenCalledWith('r1');
    expect(dialog.state()).toBe('ready');
    expect(dialog.request()?.trackingCode).toBe('0123');
    expect(dialog.title()).toContain('0123');
    expect(dialog.companions()).toHaveLength(1);
    expect(dialog.amount()).toBe(new Intl.NumberFormat('fa-IR').format(5000000));
    expect(dialog.variant()).toBe('success');
  });

  it('lists the latest inquiries read-only, named, with their result and date', () => {
    const withInquiries: RequestDetails = {
      ...issued,
      inquiries: [
        { inquiry: 'SABT_AHVAL', result: 'PASSED', takenAtJalali: '1405/09/28 12:42:35' },
        { inquiry: 'SEPAD', result: 'SKIPPED', takenAtJalali: '1405/09/28 12:42:35' },
        {},
      ],
    };
    const { fixture, dialog } = setup({ details: vi.fn().mockReturnValue(of(withInquiries)) });
    fixture.detectChanges();
    const [sabt, sepad, unknown] = dialog.inquiries();
    expect(sabt).toEqual({ title: 'احراز هویت (ثبت احوال)', result: 'تأیید شد', variant: 'success', note: '', takenAt: '1405/09/28 12:42:35' });
    expect(sepad.result).toBe('لازم نیست');
    expect(sepad.note).toContain('۱۸ تا ۵۰');
    expect(unknown).toEqual({ title: '', result: '', variant: 'neutral', note: '', takenAt: '' });
    const text = document.querySelector('app-request-details-dialog, sbui-modal')?.textContent ?? document.body.textContent ?? '';
    expect(text).toContain('استعلامات اخذ شده');
    expect(text).toContain('احراز هویت (ثبت احوال)');
  });

  it('says so when no inquiry was taken yet', () => {
    const { fixture, dialog } = setup({ details: vi.fn().mockReturnValue(of(issued)) });
    fixture.detectChanges();
    expect(dialog.inquiries()).toEqual([]);
    expect(document.body.textContent).toContain('استعلامی برای این درخواست ثبت نشده است.');
  });

  it('shows a companion\'s passport number in Latin digits', () => {
    const withPassport: RequestDetails = { ...issued, companions: [{ fullName: 'Sara', nationalCode: '1000000028', passportNumber: 'P1234567' }] };
    const { fixture } = setup({ details: vi.fn().mockReturnValue(of(withPassport)) });
    fixture.detectChanges();
    const cell = [...document.querySelectorAll('.latin')].find((e) => e.textContent?.trim() === 'P1234567');
    expect(cell?.tagName).toBe('BDI');
  });

  it('is loading, with nothing to show or do, until the answer comes', () => {
    const { dialog } = setup({ details: () => NEVER });
    expect(dialog.state()).toBe('loading');
    expect(dialog.request()).toBeNull();
    expect(dialog.title()).toBe('جزئیات درخواست');
    expect(dialog.amount()).toBe('');
    expect(dialog.action()).toBeNull();
    expect(dialog.texts()).toBeNull();
  });

  it('says not found for a 404 (another agency\'s request looks the same)', () => {
    const { dialog } = setup({ details: () => throwError(() => new HttpErrorResponse({ status: 404 })) });
    expect(dialog.state()).toBe('not-found');
  });

  it('says error for any other failure and can retry', () => {
    const details = vi.fn().mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 }))).mockReturnValue(of(issued));
    const { dialog } = setup({ details });
    expect(dialog.state()).toBe('error');
    dialog.load();
    expect(dialog.state()).toBe('ready');
  });

  it('starts over when the list asks for another request', () => {
    const details = vi.fn().mockReturnValue(of(issued));
    const { fixture, dialog } = setup({ details });
    dialog.outcome.set({ outcome: 'CANCELLED' });
    fixture.componentRef.setInput('requestId', 'r2');
    fixture.detectChanges();
    expect(details).toHaveBeenLastCalledWith('r2');
    expect(dialog.outcome()).toBeNull();
  });

  it('does not load when there is no id to retry', () => {
    const details = vi.fn();
    setup({ details }, null).dialog.load();
    expect(details).not.toHaveBeenCalled();
  });
});

describe('RequestDetailsDialog cancel and revoke', () => {
  it('offers a revocation for an issued request and a cancel for a pending one', () => {
    expect(setup({ details: () => of(issued) }).dialog.texts()?.button).toBe('ثبت درخواست ابطال');
    TestBed.resetTestingModule();
    expect(setup({ details: () => of(pending) }).dialog.texts()?.button).toBe('ثبت درخواست انصراف');
  });

  it('asks first and closes the confirmation on dismiss', () => {
    const { dialog } = setup({ details: () => of(pending) });
    dialog.ask();
    expect(dialog.confirmOpen()).toBe(true);
    dialog.dismiss();
    expect(dialog.confirmOpen()).toBe(false);
  });

  it('cancels, tells the list, reloads and reports the outcome', () => {
    const details = vi.fn().mockReturnValueOnce(of(pending)).mockReturnValue(of({ request: { ...pending.request, status: 'CANCELLED' }, companions: [] }));
    const cancel = vi.fn().mockReturnValue(of({ requestId: 'r1', outcome: 'CANCELLED', status: 'CANCELLED' }));
    const { dialog } = setup({ details, cancel });
    const changed = vi.fn();
    dialog.changed.subscribe(changed);
    dialog.ask();
    dialog.confirm();
    expect(cancel).toHaveBeenCalledWith('r1', 'cancel');
    expect(dialog.outcome()?.outcome).toBe('CANCELLED');
    expect(dialog.confirmOpen()).toBe(false);
    expect(dialog.working()).toBe(false);
    expect(details).toHaveBeenCalledTimes(2);
    expect(changed).toHaveBeenCalledOnce();
    expect(dialog.texts()).toBeNull();
  });

  it('reports a revocation request on the same request (D73)', () => {
    const cancel = vi.fn().mockReturnValue(of({ requestId: 'r1', outcome: 'REVOCATION_REQUESTED', status: 'REVOCATION_PENDING' }));
    const { dialog } = setup({ details: () => of(issued), cancel });
    dialog.confirm();
    expect(cancel).toHaveBeenCalledWith('r1', 'revoke');
    expect(dialog.outcome()).toEqual({ requestId: 'r1', outcome: 'REVOCATION_REQUESTED', status: 'REVOCATION_PENDING' });
  });

  it('shows the backend message for a refusal and reloads on a conflict', () => {
    const details = vi.fn().mockReturnValue(of(issued));
    const cancel = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { detail: 'درخواست ابطال قبلاً ثبت شده است.' } })));
    const { dialog } = setup({ details, cancel });
    dialog.confirm();
    expect(dialog.problem()).toBe('درخواست ابطال قبلاً ثبت شده است.');
    expect(details).toHaveBeenCalledTimes(2);
    expect(dialog.working()).toBe(false);
    expect(dialog.confirmOpen()).toBe(false);
  });

  it('shows a generic message for other failures without reloading', () => {
    const details = vi.fn().mockReturnValue(of(issued));
    const cancel = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    const { dialog } = setup({ details, cancel });
    dialog.confirm();
    expect(dialog.problem()).toContain('ممکن نشد');
    expect(details).toHaveBeenCalledTimes(1);
  });

  it('ignores a second confirm while one is running, and cannot be dismissed or closed meanwhile', () => {
    const cancel = vi.fn().mockReturnValue(NEVER);
    const { dialog } = setup({ details: () => of(issued), cancel });
    const closed = vi.fn();
    dialog.closed.subscribe(closed);
    dialog.ask();
    dialog.confirm();
    dialog.confirm();
    dialog.dismiss();
    dialog.close();
    expect(cancel).toHaveBeenCalledOnce();
    expect(dialog.working()).toBe(true);
    expect(dialog.confirmOpen()).toBe(true);
    expect(closed).not.toHaveBeenCalled();
  });

  it('shows the new status when the branch changed it after the user confirmed (D86)', () => {
    const changedMeanwhile = 'وضعیت درخواست تغییر کرده است. لطفاً وضعیت فعلی درخواست را بررسی و دوباره اقدام کنید.';
    const details = vi.fn().mockReturnValueOnce(of(pending)).mockReturnValue(of(issued));
    const cancel = vi.fn().mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { code: 'request.action-changed', detail: changedMeanwhile } })));
    const { dialog } = setup({ details, cancel });
    dialog.ask();
    dialog.confirm();
    expect(cancel).toHaveBeenCalledWith('r1', 'cancel');
    expect(dialog.problem()).toBe(changedMeanwhile);
    expect(dialog.outcome()).toBeNull();
    // reloaded: now the button is the revocation, and nothing was done in the user's name
    expect(dialog.texts()?.button).toBe('ثبت درخواست ابطال');
  });

  it('does nothing when the request has no action left', () => {
    const cancel = vi.fn();
    setup({ details: () => of({ ...issued, request: { ...issued.request, status: 'REVOKED' } }), cancel }).dialog.confirm();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('does nothing without a request id', () => {
    const cancel = vi.fn();
    setup({ cancel }, null).dialog.confirm();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('closes, also closing an open confirmation', () => {
    const { dialog } = setup({ details: () => of(pending) });
    const closed = vi.fn();
    dialog.closed.subscribe(closed);
    dialog.ask();
    dialog.close();
    expect(dialog.confirmOpen()).toBe(false);
    expect(closed).toHaveBeenCalledOnce();
  });
});
