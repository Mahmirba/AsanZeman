import { FormControl } from '@angular/forms';
import { isoToJalali } from '../../../shared/jalali';
import { amountValidator, nationalCodeValidator, notAfter, notBefore, toRegisterBody, todayIso } from './registration.model';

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
    expect(amountValidator(control('9999999999999999'))).toBeNull();
    expect(amountValidator(control(''))).toBeNull();
  });

  it('rejects zero, decimals, text and 17 digits', () => {
    for (const bad of ['0', '12.5', '-5', 'abc', '10000000000000000']) {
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
  const base = { nationalCode: ' ۱۰۰۰۰۰۰۰۱۱ ', branchCode: ' 0123 ', amount: '۱۰۰٬۰۰۰'.replace('٬', ''), dueDate: '2026-12-10', companions: [] };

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

