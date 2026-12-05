import { pickedDay } from './day';

describe('pickedDay', () => {
  it('reads the iso day of the picker value', () => {
    expect(pickedDay({ iso: '2026-11-26', display: '۱۴۰۵-۰۹-۰۵' })).toBe('2026-11-26');
  });

  it('takes a plain string as the day itself', () => {
    expect(pickedDay(' 2026-11-26 ')).toBe('2026-11-26');
  });

  it('is empty for a cleared or missing picker', () => {
    expect(pickedDay({ iso: '', display: '' })).toBe('');
    expect(pickedDay(null)).toBe('');
    expect(pickedDay(undefined)).toBe('');
    expect(pickedDay({})).toBe('');
    expect(pickedDay({ iso: 5 })).toBe('');
    expect(pickedDay(42)).toBe('');
  });
});
