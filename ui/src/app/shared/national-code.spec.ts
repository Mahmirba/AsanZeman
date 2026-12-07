import { isIranianNationalCode } from './national-code';

describe('isIranianNationalCode', () => {
  it('accepts the synthetic personas the fake services use', () => {
    for (const code of ['1000000011', '1000000028', '1000000036', '1000000044', '1000000125']) {
      expect(isIranianNationalCode(code)).toBe(true);
    }
  });

  it('accepts Persian digits and surrounding spaces', () => {
    expect(isIranianNationalCode(' ۱۰۰۰۰۰۰۰۱۱ ')).toBe(true);
  });

  it('rejects a wrong check digit', () => {
    expect(isIranianNationalCode('1000000012')).toBe(false);
  });

  it('rejects repeated digits even though their checksum works', () => {
    expect(isIranianNationalCode('1111111111')).toBe(false);
    expect(isIranianNationalCode('0000000000')).toBe(false);
  });

  it('rejects the wrong length and non-digits', () => {
    expect(isIranianNationalCode('100000001')).toBe(false);
    expect(isIranianNationalCode('10000000111')).toBe(false);
    expect(isIranianNationalCode('10000000ab')).toBe(false);
    expect(isIranianNationalCode('')).toBe(false);
  });

  it('uses 11 minus the remainder when the remainder is 2 or more', () => {
    // 0013542419: sum = 0*10+0*9+1*8+3*7+5*6+4*5+2*4+4*3+1*2 = 101, 101 % 11 = 2, check = 9
    expect(isIranianNationalCode('0013542419')).toBe(true);
  });
});
