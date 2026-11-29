import { isJalaliDate, isoToJalali, normalizeDigits } from './jalali';

describe('isoToJalali', () => {
  it('converts a Gregorian day to the API format', () => {
    expect(isoToJalali('2026-11-29')).toBe('1405/09/08');
  });

  it('gives a result the API accepts', () => {
    expect(isJalaliDate(isoToJalali('2027-01-15') ?? '')).toBe(true);
  });

  it('is null for anything that is not a real day', () => {
    expect(isoToJalali('')).toBeNull();
    expect(isoToJalali('29/11/2026')).toBeNull();
    expect(isoToJalali('2026-02-31')).toBeNull();
  });
});

describe('normalizeDigits', () => {
  it('turns Persian and Arabic-Indic digits into Latin ones', () => {
    expect(normalizeDigits('۱۴۰۵/٠٩/۱۵')).toBe('1405/09/15');
  });

  it('leaves other text alone', () => {
    expect(normalizeDigits('abc 12')).toBe('abc 12');
  });
});

describe('isJalaliDate', () => {
  it('accepts yyyy/MM/dd in any digit script', () => {
    expect(isJalaliDate('1405/09/15')).toBe(true);
    expect(isJalaliDate('۱۴۰۵/۰۹/۱۵')).toBe(true);
    expect(isJalaliDate(' 1405/01/31 ')).toBe(true);
  });

  it('allows the 31st only in the first six months', () => {
    expect(isJalaliDate('1405/06/31')).toBe(true);
    expect(isJalaliDate('1405/07/31')).toBe(false);
  });

  it('rejects a bad month or day', () => {
    expect(isJalaliDate('1405/13/01')).toBe(false);
    expect(isJalaliDate('1405/00/10')).toBe(false);
    expect(isJalaliDate('1405/05/00')).toBe(false);
  });

  it('rejects other formats', () => {
    expect(isJalaliDate('1405-09-15')).toBe(false);
    expect(isJalaliDate('05/09/15')).toBe(false);
    expect(isJalaliDate('')).toBe(false);
  });
});
