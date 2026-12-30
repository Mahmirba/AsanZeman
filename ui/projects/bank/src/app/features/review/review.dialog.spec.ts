import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { BankSessionStore, type BankUser } from '../../auth/bank-session.store';
import { BranchRequestDetails, BranchRequestsApi } from '../../api/branch-requests.api';
import { ReviewDialog } from './review.dialog';

const ali: BankUser = { id: 'u-1', name: 'ali', role: 'branch', branchCode: '0123' };

function details(status: string, lockedBy?: string, canAct = true): BranchRequestDetails {
  return {
    request: {
      canAct,
      lockedBy,
      request: { id: 'r1', trackingCode: 'T-1', status, statusLabel: status, amount: 50_000_000 } as never,
    },
    companions: [{ fullName: 'Sara', nationalCode: '1000000028', birthDate: '1370/01/01', passportNumber: 'P1' }],
    collateral: [{ depositNumber: 'D-100', kind: 'CASH', allocated: 10_000_000, collateral: 10_000_000 }],
    inquiries: [
      { inquiry: 'SABT_AHVAL', result: 'PASSED', takenAtJalali: '1405/09/08 10:00:00' },
      { inquiry: 'SEPAD', result: 'FAILED', takenAtJalali: '1405/09/08 10:00:00' },
    ],
  };
}

function setup(api: Record<string, unknown>, user: BankUser | null = ali) {
  TestBed.configureTestingModule({
    providers: [
      { provide: BranchRequestsApi, useValue: api },
      { provide: BankSessionStore, useValue: { user: signal(user) } },
    ],
  });
  const fixture = TestBed.createComponent(ReviewDialog);
  fixture.componentRef.setInput('requestId', 'r1');
  fixture.detectChanges();
  return { dialog: fixture.componentInstance, fixture, text: () => (fixture.nativeElement as HTMLElement).ownerDocument.body.textContent ?? '' };
}

describe('ReviewDialog', () => {
  it('shows the request, companions and collateral, and «اقدام» on a waiting request', () => {
    const { dialog, fixture, text } = setup({ details: () => of(details('PENDING_BRANCH_REVIEW')) });
    fixture.detectChanges();
    expect(dialog.state()).toBe('ready');
    expect(dialog.actions()).toEqual(['take']);
    expect(dialog.collateral()[0]).toMatchObject({ deposit: 'D-100', kind: 'وجه نقد' });
    expect(text()).toContain('Sara');
    expect(text()).toContain('اقدام');
  });

  it('lists the inquiries taken, named, with their result and date (UC-AZS-14)', () => {
    const { dialog, fixture, text } = setup({ details: () => of(details('PENDING_BRANCH_REVIEW')) });
    fixture.detectChanges();
    expect(dialog.inquiries()).toEqual([
      { title: 'احراز هویت (ثبت احوال)', result: 'تأیید شد', variant: 'success', note: '', takenAt: '1405/09/08 10:00:00' },
      { title: 'سامانهٔ سپاد', result: 'پاسخ نگرفت', variant: 'warning', note: '', takenAt: '1405/09/08 10:00:00' },
    ]);
    expect(text()).toContain('استعلامات اخذ شده');
  });

  it('shows a skipped Sepad as not required, with the reason, not as a failure', () => {
    const skipped = { ...details('PENDING_BRANCH_REVIEW'), inquiries: [{ inquiry: 'SEPAD', result: 'SKIPPED', takenAtJalali: '1405/09/08 10:00:00' }] };
    const { dialog, fixture, text } = setup({ details: () => of(skipped) });
    fixture.detectChanges();
    expect(dialog.inquiries()[0]).toMatchObject({ result: 'لازم نیست', variant: 'neutral' });
    expect(dialog.inquiries()[0].note).toContain('۱۸ تا ۵۰');
    expect(text()).toContain('سپاد فقط برای آقایان');
  });
  it('shows blanks for an inquiry with nothing in it', () => {
    const { dialog, fixture } = setup({ details: () => of({ ...details('PENDING_BRANCH_REVIEW'), inquiries: [{}] }) });
    fixture.detectChanges();
    expect(dialog.inquiries()).toEqual([{ title: '', result: '', variant: 'neutral', note: '', takenAt: '' }]);
  });

  it('says so when no inquiry was taken', () => {
    const { dialog, fixture, text } = setup({ details: () => of({ ...details('PENDING_BRANCH_REVIEW'), inquiries: undefined }) });
    fixture.detectChanges();
    expect(dialog.inquiries()).toEqual([]);
    expect(text()).toContain('استعلامی برای این درخواست ثبت نشده است');
  });

  it('shows the guarantee and passport numbers, and takes the guarantee number, in Latin digits', () => {
    const held = details('UNDER_ACTION', 'ali');
    const { dialog, fixture } = setup({ details: () => of({ ...held, request: { ...held.request, guaranteeNumber: 'G-12' } }) });
    fixture.detectChanges();
    dialog.start('issue');
    fixture.detectChanges();
    const latin = [...document.querySelectorAll('.modal-dialog .latin')].map((e) => e.textContent?.trim());
    expect(latin).toEqual(expect.arrayContaining(['G-12', 'P1']));
    // sbui puts the id on the inner <input>; `.latin input` styles it through the host
    expect(document.querySelector('input#review-guarantee')?.closest('.latin')).not.toBeNull();
  });

  it('takes the request after the confirmation, says so, and reloads', () => {
    let calls = 0;
    const take = vi.fn(() => of({ requestId: 'r1', status: 'UNDER_ACTION', statusLabel: 'در حال اقدام' }));
    const { dialog } = setup({ details: () => of(details(calls++ ? 'UNDER_ACTION' : 'PENDING_BRANCH_REVIEW', calls > 1 ? 'ali' : undefined)), take });
    const changed = vi.fn();
    dialog.changed.subscribe(changed);
    dialog.start('take');
    expect(dialog.confirmText()?.title).toBe('اقدام روی درخواست');
    dialog.confirm();
    expect(take).toHaveBeenCalledWith('r1');
    expect(changed).toHaveBeenCalled();
    expect(dialog.done()).toContain('در حال اقدام');
    expect(dialog.actions()).toEqual(['issue', 'reject', 'abandon']);
  });

  it('shows the backend message when someone else took it first', () => {
    const error = new HttpErrorResponse({ status: 409, error: { detail: 'این درخواست در اختیار reza است.' } });
    const { dialog } = setup({ details: () => of(details('PENDING_BRANCH_REVIEW')), take: () => throwError(() => error) });
    dialog.start('take');
    dialog.confirm();
    expect(dialog.problem()).toBe('این درخواست در اختیار reza است.');
    expect(dialog.pending()).toBeNull();
  });

  it('rejects only with a reason and a comment, from the reasons of the request type', () => {
    const reject = vi.fn(() => of({ requestId: 'r1', status: 'REJECTED', statusLabel: 'رد شده' }));
    const reasons = vi.fn(() => of([{ id: 'x', text: 'Documents are incomplete' }]));
    const { dialog } = setup({ details: () => of(details('UNDER_ACTION', 'ali')), reasons, reject });
    dialog.start('reject');
    expect(reasons).toHaveBeenCalledWith('ISSUANCE');
    expect(dialog.reasonOptions()).toEqual([{ label: 'Documents are incomplete', value: 'x' }]);
    dialog.confirm();
    expect(dialog.formError()).toContain('دلیل رد');
    dialog.reasonId.set('x');
    dialog.confirm();
    expect(dialog.formError()).toContain('توضیح');
    dialog.comment.set('x'.repeat(201));
    dialog.confirm();
    expect(dialog.formError()).toContain('۲۰۰');
    dialog.comment.set(' missing passport ');
    dialog.confirm();
    expect(reject).toHaveBeenCalledWith('r1', 'x', 'missing passport');
  });

  it('says when the reasons cannot be read', () => {
    const { dialog } = setup({ details: () => of(details('UNDER_ACTION', 'ali')), reasons: () => throwError(() => new Error('x')) });
    dialog.start('reject');
    expect(dialog.formError()).toContain('دلایل رد');
  });

  it('issues with a valid guarantee number, in Latin digits', () => {
    const issue = vi.fn(() => of({ requestId: 'r1', status: 'ISSUED', statusLabel: 'صادر شده' }));
    const { dialog } = setup({ details: () => of(details('UNDER_ACTION', 'ali')), issue });
    expect(dialog.actions()).toEqual(['issue', 'reject', 'abandon']);
    expect(dialog.label('abandon')).toBe('لغو اقدام');
    dialog.start('issue');
    dialog.guaranteeNumber.set('بد');
    dialog.confirm();
    expect(issue).not.toHaveBeenCalled();
    dialog.guaranteeNumber.set(' G-۱۲ ');
    dialog.confirm();
    expect(issue).toHaveBeenCalledWith('r1', 'G-12');
  });

  it('lets an admin free a request someone else holds, with a reason', () => {
    const forceRelease = vi.fn(() => of({ requestId: 'r1', status: 'PENDING_BRANCH_REVIEW', statusLabel: 'در انتظار' }));
    const admin: BankUser = { ...ali, name: 'boss', role: 'admin' };
    const { dialog } = setup({ details: () => of(details('UNDER_ACTION', 'reza')), forceRelease }, admin);
    expect(dialog.readOnlyNote()).toContain('reza');
    expect(dialog.actions()).toEqual(['forceRelease']);
    dialog.start('forceRelease');
    dialog.confirm();
    expect(dialog.formError()).toContain('دلیل آزادسازی');
    dialog.releaseReason.set('y'.repeat(201));
    dialog.confirm();
    expect(dialog.formError()).toContain('۲۰۰');
    dialog.releaseReason.set('on leave');
    dialog.confirm();
    expect(forceRelease).toHaveBeenCalledWith('r1', 'on leave');
  });

  it('calls the other steps on their own endpoints', () => {
    const result = of({ requestId: 'r1', status: 'X', statusLabel: 'X' });
    const api = { details: () => of(details('UNDER_ACTION', 'ali')), abandon: vi.fn(() => result), completeRevocation: vi.fn(() => result) };
    const { dialog } = setup(api);
    for (const action of ['abandon', 'completeRevocation'] as const) {
      dialog.start(action);
      dialog.confirm();
    }
    expect(api.abandon).toHaveBeenCalled();
    expect(api.completeRevocation).toHaveBeenCalled();
  });

  it('is read-only for another branch, and says a missing request was not found', () => {
    const other = setup({ details: () => of(details('PENDING_BRANCH_REVIEW', undefined, false)) });
    expect(other.dialog.readOnlyNote()).toContain('شعبهٔ شما نیست');
    expect(other.dialog.actions()).toEqual([]);
    TestBed.resetTestingModule();
    const missing = setup({ details: () => throwError(() => new HttpErrorResponse({ status: 404 })) });
    expect(missing.dialog.state()).toBe('not-found');
    TestBed.resetTestingModule();
    const down = setup({ details: () => throwError(() => new HttpErrorResponse({ status: 503 })) });
    expect(down.dialog.state()).toBe('error');
  });

  it('closes unless a step is running, and cancel clears the form', () => {
    const { dialog } = setup({ details: () => of(details('UNDER_ACTION', 'ali')), reasons: () => of([]) });
    const closed = vi.fn();
    dialog.closed.subscribe(closed);
    dialog.start('reject');
    dialog.cancel();
    expect(dialog.pending()).toBeNull();
    dialog.working.set(true);
    dialog.close();
    expect(closed).not.toHaveBeenCalled();
    dialog.working.set(false);
    dialog.close();
    expect(closed).toHaveBeenCalled();
  });

  it('drops a late answer for a request the dialog no longer shows', () => {
    const first = new Subject<BranchRequestDetails>();
    const second = details('ISSUED');
    const { dialog, fixture } = setup({ details: (id: string) => (id === 'r1' ? first : of(second)) });

    fixture.componentRef.setInput('requestId', 'r2');
    fixture.detectChanges();
    first.next(details('PENDING_BRANCH_REVIEW'));

    expect(dialog.request()?.status).toBe('ISSUED');
  });

  it('does not offer the reasons of an earlier request while the new list loads', () => {
    const reasons = new Subject<{ id: string; text: string }[]>();
    const { dialog } = setup({ details: () => of(details('UNDER_ACTION', 'ali')), reasons: () => reasons });
    dialog.reasonOptions.set([{ label: 'old', value: 'x' }]);

    dialog.start('reject');

    expect(dialog.reasonOptions()).toEqual([]);
    reasons.next([{ id: 'n1', text: 'new' }]);
    expect(dialog.reasonOptions()).toEqual([{ label: 'new', value: 'n1' }]);
  });
});