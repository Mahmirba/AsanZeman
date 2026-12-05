import { FormControl } from '@angular/forms';
import { isoToJalali } from '@asanzeman/shared/jalali';
import { amountValidator, dayRequired, nationalCodeValidator, notAfter, notBefore, toRegisterBody, todayIso } from './registration.model';

const isoJalali = (iso: string): string => isoToJalali(iso) ?? 'invalid';

const control = (value: unknown) => new FormControl(value);

describe('nationalCodeValidator', () => {
  it('passes a valid code and an empty value', () => {
    expect(nationalCodeValidator(control('1000000011'))).toBeNull();
    expect(nationalCodeValidator(control(''))).toBeNull();
    expect(nationalCodeValidator(control(null))).toBeNull();
  });

  it('flags an invalid code', () => {
    expect(nationalCodeValidator(control('1000000012'))).toEqual({ nationalCode: true });
  });
});

describe('amountValidator', () => {
  it('accepts whole rials in any digit script, up to 16 digits', () => {
    expect(amountValidator(control('100000000'))).toBeNull();
    expect(amountValidator(control('۱۰۰۰۰۰۰۰۰'))).toBeNull();
    expect(amountValidator(control('9007199254740991'))).toBeNull();
    expect(amountValidator(control('۱٬۲۳۴٬۵۶۷'))).toBeNull();
    expect(amountValidator(control(''))).toBeNull();
  });

  it('rejects zero, decimals, text and 17 digits', () => {
    for (const bad of ['0', '12.5', '-5', 'abc', '9007199254740992', '10000000000000000']) {
      expect(amountValidator(control(bad))).toEqual({ amount: true });
    }
  });
});

describe('date validators', () => {
  const today = () => '2026-11-29';

  it('notBefore allows today and later, flags the past', () => {
    expect(notBefore(today)(control('2026-11-29'))).toBeNull();
    expect(notBefore(today)(control('2027-01-01'))).toBeNull();
    expect(notBefore(today)(control('2026-11-28'))).toEqual({ past: true });
    expect(notBefore(today)(control(''))).toBeNull();
  });

  it('notAfter allows today and earlier, flags the future', () => {
    expect(notAfter(today)(control('2026-11-29'))).toBeNull();
    expect(notAfter(today)(control('1990-01-01'))).toBeNull();
    expect(notAfter(today)(control('2026-11-30'))).toEqual({ future: true });
    expect(notAfter(today)(control(''))).toBeNull();
  });
});

describe('todayIso', () => {
  it('writes the local day with zero padding', () => {
    expect(todayIso(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(todayIso(new Date(2026, 10, 29))).toBe('2026-11-29');
  });
});

describe('toRegisterBody', () => {
  const base = { nationalCode: ' ۱۰۰۰۰۰۰۰۱۱ ', branchCode: ' 0123 ', amount: '۱۰۰٬۰۰۰', dueDate: '2026-12-10', companions: [] };

  it('normalises digits, trims and writes Jalali dates', () => {
    expect(toRegisterBody(base)).toEqual({
      nationalCode: '1000000011',
      branchCode: '0123',
      amount: 100000,
      dueDate: isoJalali('2026-12-10'),
    });
  });

  it('sends companions with their Jalali birth dates', () => {
    const body = toRegisterBody({
      ...base,
      companions: [{ fullName: ' Sara Rezaei ', nationalCode: '۱۰۰۰۰۰۰۰۲۸', birthDate: '2001-03-21', passportNumber: ' P1234567 ' }],
    });
    expect(body.companions).toEqual([
      { fullName: 'Sara Rezaei', nationalCode: '1000000028', birthDate: isoJalali('2001-03-21'), passportNumber: 'P1234567' },
    ]);
  });

  it('leaves out the companions key when there are none', () => {
    expect('companions' in toRegisterBody(base)).toBe(false);
  });
});


describe('date pickers that report { iso, display } (the sbui picker)', () => {
  const picked = (iso: string) => ({ iso, display: '۱۴۰۵-۰۹-۰۵' });
  const today = () => '2026-11-29';

  it('dayRequired wants a day, and treats an empty picker as empty', () => {
    expect(dayRequired(control(picked('2026-11-26')))).toBeNull();
    expect(dayRequired(control('2026-11-26'))).toBeNull();
    expect(dayRequired(control(picked('')))).toEqual({ required: true });
    expect(dayRequired(control(''))).toEqual({ required: true });
    expect(dayRequired(control(null))).toEqual({ required: true });
  });

  it('notAfter and notBefore compare the iso day, not the object', () => {
    expect(notAfter(today)(control(picked('2026-11-26')))).toBeNull();
    expect(notAfter(today)(control(picked('2026-12-01')))).toEqual({ future: true });
    expect(notBefore(today)(control(picked('2026-12-01')))).toBeNull();
    expect(notBefore(today)(control(picked('2026-11-01')))).toEqual({ past: true });
    expect(notBefore(today)(control(picked('')))).toBeNull();
  });

  it('toRegisterBody turns picker days into Jalali dates', () => {
    const body = toRegisterBody({
      nationalCode: '1000000011',
      branchCode: '0123',
      amount: '1000',
      dueDate: picked('2026-11-29'),
      companions: [{ fullName: 'Sara', nationalCode: '1000000028', birthDate: picked('2026-11-26'), passportNumber: 'P1' }],
    });
    expect(body.dueDate).toBe('1405/09/08');
    expect(body.companions?.[0].birthDate).toBe('1405/09/05');
  });

  it('toRegisterBody leaves an empty picker blank', () => {
    expect(toRegisterBody({ nationalCode: '1', branchCode: '1', amount: '1', dueDate: null, companions: [] }).dueDate).toBe('');
  });
});
