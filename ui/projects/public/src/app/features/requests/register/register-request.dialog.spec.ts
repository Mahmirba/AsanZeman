import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';

import { NEVER, Subject, of, throwError } from 'rxjs';
import { AgencyRegistrationApi } from '../../../api/agency-registration.api';
import { RegisterRequestDialog, fieldError } from './register-request.dialog';

function setup(api: Partial<AgencyRegistrationApi> = {}) {
  TestBed.configureTestingModule({ providers: [{ provide: AgencyRegistrationApi, useValue: api }] });
  return TestBed.runInInjectionContext(() => new RegisterRequestDialog());
}

const customer = { cif: '55511', nationalCode: '1000000011', fullName: 'Ali Rezaei', birthDate: '1369/02/27', mobile: '09121234567' };
const problem = (status: number, detail: string) => new HttpErrorResponse({ status, error: { detail } });

function fillValid(page: RegisterRequestDialog): void {
  page.form.patchValue({ nationalCode: '1000000011', branchCode: '0123', amount: '100000000', dueDate: '2099-01-01' });
}

describe('fieldError', () => {
  it('is empty while untouched or valid', () => {
    expect(fieldError({ touched: false, errors: { required: true } })).toBe('');
    expect(fieldError({ touched: true, errors: null })).toBe('');
  });

  it('gives a Persian message for the first known error', () => {
    expect(fieldError({ touched: true, errors: { required: true } })).toContain('الزامی');
    expect(fieldError({ touched: true, errors: { nationalCode: true } })).toContain('کد ملی');
    expect(fieldError({ touched: true, errors: { amount: true } })).toContain('مبلغ');
    expect(fieldError({ touched: true, errors: { past: true } })).toContain('گذشته');
    expect(fieldError({ touched: true, errors: { future: true } })).toContain('آینده');
    expect(fieldError({ touched: true, errors: { maxlength: {} } })).toContain('طولانی');
  });

  it('is empty for an error it has no message for', () => {
    expect(fieldError({ touched: true, errors: { other: true } })).toBe('');
  });
});

describe('RegisterRequestDialog companions', () => {
  it('adds up to five companions and no more', () => {
    const page = setup();
    for (let i = 0; i < 7; i++) page.addCompanion();
    expect(page.companions.length).toBe(5);
    expect(page.companionCount()).toBe(5);
  });

  it('removes a companion', () => {
    const page = setup();
    page.addCompanion();
    page.addCompanion();
    page.removeCompanion(0);
    expect(page.companionCount()).toBe(1);
  });
});

describe('RegisterRequestDialog lookup', () => {
  it('does not call the API for an invalid national code', () => {
    const lookupCustomer = vi.fn();
    const page = setup({ lookupCustomer });
    page.form.controls.nationalCode.setValue('1000000012');
    page.lookup();
    expect(lookupCustomer).not.toHaveBeenCalled();
    expect(page.form.controls.nationalCode.touched).toBe(true);
  });

  it('shows the customer that was found', () => {
    const lookupCustomer = vi.fn().mockReturnValue(of({ ...customer, nationalCode: undefined }));
    const page = setup({ lookupCustomer });
    page.form.controls.nationalCode.setValue('۱۰۰۰۰۰۰۰۱۱');
    page.lookup();
    expect(lookupCustomer).toHaveBeenCalledWith('1000000011');
    expect(page.customer()?.fullName).toBe('Ali Rezaei');
    expect(page.lookingUp()).toBe(false);
  });

  it('drops an answer for a national code that was changed while the lookup ran', () => {
    const answer = new Subject<typeof customer>();
    const page = setup({ lookupCustomer: () => answer });
    page.form.controls.nationalCode.setValue('1000000011');
    page.lookup();
    page.form.controls.nationalCode.setValue('0012345679');
    answer.next(customer);
    answer.complete();
    expect(page.customer()).toBeNull();
    expect(page.lookingUp()).toBe(false);
  });

  it('drops a failure for a national code that was changed while the lookup ran', () => {
    const answer = new Subject<typeof customer>();
    const page = setup({ lookupCustomer: () => answer });
    page.form.controls.nationalCode.setValue('1000000011');
    page.lookup();
    page.form.controls.nationalCode.setValue('0012345679');
    answer.error(problem(400, 'not a customer'));
    expect(page.lookupProblem()).toBe('');
    expect(page.lookingUp()).toBe(false);
  });

  it('shows the backend message when the customer is not found', () => {
    const page = setup({ lookupCustomer: () => throwError(() => problem(400, 'اطلاعات وارد شده مربوط به مشتری بانک نیست.')) });
    page.form.controls.nationalCode.setValue('1000000011');
    page.lookup();
    expect(page.lookupProblem()).toBe('اطلاعات وارد شده مربوط به مشتری بانک نیست.');
    expect(page.customer()).toBeNull();
  });

  it('shows a generic message when the failure has no detail', () => {
    const page = setup({ lookupCustomer: () => throwError(() => new HttpErrorResponse({ status: 0 })) });
    page.form.controls.nationalCode.setValue('1000000011');
    page.lookup();
    expect(page.lookupProblem()).toContain('ممکن نشد');
  });

  it('ignores a second lookup while one is running', () => {
    const lookupCustomer = vi.fn().mockReturnValue(NEVER);
    const page = setup({ lookupCustomer });
    page.form.controls.nationalCode.setValue('1000000011');
    page.lookup();
    page.lookup();
    expect(lookupCustomer).toHaveBeenCalledOnce();
  });

  it('forgets the customer when the national code changes', () => {
    const page = setup({ lookupCustomer: () => of(customer) });
    page.form.controls.nationalCode.setValue('1000000011');
    page.lookup();
    expect(page.customer()).not.toBeNull();
    page.form.controls.nationalCode.setValue('1000000011 ');
    expect(page.customer()).not.toBeNull();
    page.form.controls.nationalCode.setValue('1000000028');
    expect(page.customer()).toBeNull();
  });
});

describe('RegisterRequestDialog submit', () => {
  it('asks for a customer lookup first', () => {
    const register = vi.fn();
    const page = setup({ register });
    fillValid(page);
    page.next();
    page.submit();
    expect(page.submitProblem()).toContain('جستجو');
    expect(register).not.toHaveBeenCalled();
  });

  it('does not send an invalid form', () => {
    const register = vi.fn();
    const page = setup({ register, lookupCustomer: () => of(customer) });
    page.form.controls.nationalCode.setValue('1000000011');
    page.lookup();
    page.next();
    page.submit();
    expect(register).not.toHaveBeenCalled();
    expect(page.form.controls.branchCode.touched).toBe(true);
  });

  it('registers the request and shows the tracking code', () => {
    const register = vi.fn().mockReturnValue(of({ id: 'r1', trackingCode: '012300420509080001', status: 'REGISTERED_AT_AGENCY' }));
    const page = setup({ register, lookupCustomer: () => of(customer) });
    fillValid(page);
    page.lookup();
    page.addCompanion();
    page.companions.at(0).setValue({ fullName: 'Sara', nationalCode: '1000000028', birthDate: '2001-03-21', passportNumber: 'P1' });
    page.next();
    page.submit();
    const body = register.mock.calls[0][0];
    expect(body).toMatchObject({ nationalCode: '1000000011', branchCode: '0123', amount: 100000000 });
    expect(body.companions).toHaveLength(1);
    expect(page.result()?.trackingCode).toBe('012300420509080001');
    expect(page.submitting()).toBe(false);
  });

  it('shows the backend message when registration is refused', () => {
    const page = setup({
      register: () => throwError(() => problem(409, 'درخواست تکراری است.')),
      lookupCustomer: () => of(customer),
    });
    fillValid(page);
    page.lookup();
    page.next();
    page.submit();
    expect(page.submitProblem()).toBe('درخواست تکراری است.');
    expect(page.result()).toBeNull();
    expect(page.submitting()).toBe(false);
  });

  it('shows a generic message when the failure has no detail', () => {
    const page = setup({ register: () => throwError(() => new HttpErrorResponse({ status: 503 })), lookupCustomer: () => of(customer) });
    fillValid(page);
    page.lookup();
    page.next();
    page.submit();
    expect(page.submitProblem()).toContain('ممکن نشد');
  });

  it('ignores a second submit while one is running', () => {
    const register = vi.fn().mockReturnValue(NEVER);
    const page = setup({ register, lookupCustomer: () => of(customer) });
    fillValid(page);
    page.lookup();
    page.next();
    page.submit();
    page.next();
    page.submit();
    expect(register).toHaveBeenCalledOnce();
  });

  it('starts over after a registration', () => {
    const page = setup({ register: () => of({ trackingCode: 'T' }), lookupCustomer: () => of(customer) });
    fillValid(page);
    page.lookup();
    page.addCompanion();
    page.next();
    page.submit();
    page.reset();
    expect(page.result()).toBeNull();
    expect(page.customer()).toBeNull();
    expect(page.companionCount()).toBe(0);
    expect(page.form.controls.amount.value).toBe('');
  });

  it('tells the list a request was registered', () => {
    const page = setup({ register: () => of({ trackingCode: 'T' }), lookupCustomer: () => of(customer) });
    const registered = vi.fn();
    page.registered.subscribe(registered);
    fillValid(page);
    page.lookup();
    page.next();
    page.submit();
    expect(registered).toHaveBeenCalledOnce();
  });

  it('keeps a draft when the dialog is closed, but starts clean after a registration', () => {
    const page = setup({ register: () => of({ trackingCode: 'T' }), lookupCustomer: () => of(customer) });
    const closed = vi.fn();
    page.closed.subscribe(closed);
    fillValid(page);
    page.close();
    expect(closed).toHaveBeenCalledOnce();
    expect(page.form.controls.amount.value).toBe('100000000');
    page.lookup();
    page.next();
    page.submit();
    page.close();
    expect(page.result()).toBeNull();
    expect(page.form.controls.amount.value).toBe('');
    expect(closed).toHaveBeenCalledTimes(2);
  });

  it('cannot be closed while a registration is being sent', () => {
    const page = setup({ register: () => NEVER, lookupCustomer: () => of(customer) });
    const closed = vi.fn();
    page.closed.subscribe(closed);
    fillValid(page);
    page.lookup();
    page.next();
    page.submit();
    page.close();
    expect(closed).not.toHaveBeenCalled();
  });

  it('searches branches through the API', () => {
    const branches = vi.fn().mockReturnValue(of([]));
    const page = setup({ branches });
    page.branchSearch('ولی').subscribe();
    expect(branches).toHaveBeenCalledWith('ولی');
  });
});

describe('RegisterRequestDialog calendar', () => {
  it('scrolls an open calendar into view after a click', async () => {
    vi.useFakeTimers();
    try {
      TestBed.configureTestingModule({ providers: [{ provide: AgencyRegistrationApi, useValue: {} }] });
      const fixture = TestBed.createComponent(RegisterRequestDialog);
      const calendar = document.createElement('div');
      calendar.className = 'calendar';
      const scrollIntoView = vi.fn();
      calendar.scrollIntoView = scrollIntoView;
      (fixture.nativeElement as HTMLElement).appendChild(calendar);
      fixture.componentInstance.revealCalendar();
      await vi.runAllTimersAsync();
      expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('reveals the calendar when a date picker is opened from the keyboard (Enter or Space), not only by a click', () => {
    TestBed.configureTestingModule({ providers: [{ provide: AgencyRegistrationApi, useValue: {} }] });
    const fixture = TestBed.createComponent(RegisterRequestDialog);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    const reveal = vi.spyOn(fixture.componentInstance, 'revealCalendar').mockImplementation(() => undefined);
    const form = document.querySelector('form.modal-dialog__body') as HTMLFormElement;
    for (const key of ['Enter', ' ', 'a']) form.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
    form.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(reveal).toHaveBeenCalledTimes(3);
  });

  it('does nothing when no calendar is open', async () => {
    vi.useFakeTimers();
    try {
      TestBed.configureTestingModule({ providers: [{ provide: AgencyRegistrationApi, useValue: {} }] });
      const fixture = TestBed.createComponent(RegisterRequestDialog);
      fixture.componentInstance.revealCalendar();
      await expect(vi.runAllTimersAsync()).resolves.not.toThrow();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('RegisterRequestDialog with the real date picker values', () => {
  const picked = (iso: string) => ({ iso, display: 'x' });

  it('registers when the pickers hold { iso, display } objects', () => {
    const register = vi.fn().mockReturnValue(of({ trackingCode: 'T' }));
    const page = setup({ register, lookupCustomer: () => of(customer) });
    page.form.patchValue({ nationalCode: '1000000011', branchCode: '0123', amount: '100000000', dueDate: picked('2099-01-01') });
    page.lookup();
    page.addCompanion();
    page.companions.at(0).setValue({ fullName: 'Sara', nationalCode: '1000000028', birthDate: picked('2001-03-21'), passportNumber: 'P1' });
    page.next();
    page.submit();
    expect(page.form.valid).toBe(true);
    const body = register.mock.calls[0][0];
    expect(body.dueDate).toMatch(/^\d{4}\/\d{2}\/\d{2}$/);
    expect(body.companions[0].birthDate).toMatch(/^\d{4}\/\d{2}\/\d{2}$/);
  });

  it('refuses a birth date in the future and an empty picker', () => {
    const register = vi.fn();
    const page = setup({ register, lookupCustomer: () => of(customer) });
    page.form.patchValue({ nationalCode: '1000000011', branchCode: '0123', amount: '1', dueDate: picked('') });
    page.lookup();
    page.addCompanion();
    page.companions.at(0).setValue({ fullName: 'Sara', nationalCode: '1000000028', birthDate: picked('2099-01-01'), passportNumber: 'P1' });
    page.next();
    page.submit();
    expect(page.form.controls.dueDate.errors).toEqual({ required: true });
    expect(page.companions.at(0).controls.birthDate.errors).toEqual({ future: true });
    expect(register).not.toHaveBeenCalled();
  });
});

describe('RegisterRequestDialog preview (UC-AZS-8, steps 9 to 11)', () => {
  it('shows the request before «ثبت نهایی», with the branch as the list named it, and lets it be edited', () => {
    const register = vi.fn().mockReturnValue(of({ id: 'r1', trackingCode: 'T-1' }));
    const branches = vi.fn().mockReturnValue(of([{ value: '0123', label: 'Valiasr - Tehran (0123)' }]));
    const page = setup({ register, branches, lookupCustomer: () => of(customer) });
    page.branchSearch('Val').subscribe();
    fillValid(page);
    page.lookup();
    page.addCompanion();
    page.companions.at(0).patchValue({ fullName: 'Sara', nationalCode: '1000000028', birthDate: '2010-03-21', passportNumber: 'P1' });
    page.next();
    const preview = page.preview();
    expect(preview?.customer.fullName).toBe('Ali Rezaei');
    expect(preview?.branch).toBe('Valiasr - Tehran (0123)');
    expect(preview?.amount).toBe('۱۰۰٬۰۰۰٬۰۰۰');
    expect(preview?.body.companions?.length).toBe(1);
    expect(register).not.toHaveBeenCalled();
    page.edit();
    expect(page.preview()).toBeNull();
    expect(page.form.controls.amount.value).toBe('100000000');
    page.next();
    page.submit();
    expect(register).toHaveBeenCalledOnce();
    expect(page.preview()).toBeNull();
    expect(page.result()?.trackingCode).toBe('T-1');
  });

  it('shows the code when the branch was never offered by the list, and sends nothing without a preview', () => {
    const register = vi.fn();
    const page = setup({ register, lookupCustomer: () => of(customer) });
    page.submit();
    expect(register).not.toHaveBeenCalled();
    fillValid(page);
    page.lookup();
    page.next();
    expect(page.preview()?.branch).toBe('0123');
  });
});
