import { isJalaliDate, normalizeDigits } from './jalali';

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
