import { MAX_AMOUNT, amountDigits, formatAmountInput, formatRials, parseAmount } from './amount';

const fa = (n: number | bigint) => new Intl.NumberFormat('fa-IR').format(n);

describe('amountDigits', () => {
  it('keeps the digits of any script and drops every kind of thousands separator and space', () => {
    expect(amountDigits('۱٬۲۳۴٬۵۶۷')).toBe('1234567');
    expect(amountDigits('1,234,567')).toBe('1234567');
    expect(amountDigits('١٢٣،٤٥٦')).toBe('123456');
    expect(amountDigits(' 12 345 ')).toBe('12345');
  });
});

describe('parseAmount', () => {
  it('reads a grouped amount in any digit script', () => {
    expect(parseAmount('۱۰۰٬۰۰۰٬۰۰۰')).toBe(100000000);
    expect(parseAmount('2,500')).toBe(2500);
  });

  it('accepts up to the largest exactly representable amount', () => {
    expect(parseAmount(String(MAX_AMOUNT))).toBe(MAX_AMOUNT);
    expect(parseAmount(String(MAX_AMOUNT + 2))).toBeNull();
  });

  it('refuses empty, zero, decimals, text and negatives', () => {
    for (const bad of ['', '   ', '0', '000', '12.5', 'abc', '-5', '1e6']) {
      expect(parseAmount(bad)).toBeNull();
    }
  });
});

describe('formatRials', () => {
  it('groups by thousands in Persian digits', () => {
    expect(formatRials(5000000)).toBe(fa(5000000));
    expect(formatRials(5000000)).toContain('٬');
    expect(formatRials(0)).toBe(fa(0));
  });

  it('is empty when there is no amount', () => {
    expect(formatRials(undefined)).toBe('');
    expect(formatRials(null)).toBe('');
  });
});

describe('formatAmountInput', () => {
  it('groups what was typed and puts the caret at the end', () => {
    const result = formatAmountInput('1234567', 7);
    expect(result.text).toBe(fa(1234567));
    expect(result.caret).toBe(result.text.length);
  });

  it('keeps the caret after the digit that was just typed in the middle', () => {
    const result = formatAmountInput('9' + fa(1234567), 1);
    expect(result.text).toBe(fa(91234567));
    expect(result.caret).toBe(1);
  });

  it('keeps the caret after the same digit when grouping moves the separators', () => {
    // 1,234 with a 5 typed after the 4: 12,345 - the caret stays after the 5, past the new separator position
    const result = formatAmountInput(fa(1234) + '5', fa(1234).length + 1);
    expect(result.text).toBe(fa(12345));
    expect(result.caret).toBe(result.text.length);
  });

  it('drops anything that is not a digit', () => {
    expect(formatAmountInput('12ab,3.4', 8).text).toBe(fa(1234));
  });

  it('accepts Persian digits and separators that are pasted', () => {
    expect(formatAmountInput('۵۰۰۰٬۰۰۰', 8).text).toBe(fa(5000000));
  });

  it('removes leading zeros but keeps a lone zero', () => {
    expect(formatAmountInput('000123', 6).text).toBe(fa(123));
    expect(formatAmountInput('0', 1).text).toBe(fa(0));
  });

  it('is empty (caret 0) when no digit is left', () => {
    expect(formatAmountInput('', 0)).toEqual({ text: '', caret: 0 });
    expect(formatAmountInput('abc', 3)).toEqual({ text: '', caret: 0 });
  });

  it('groups 16 digits exactly, beyond what a number can hold', () => {
    expect(formatAmountInput('9999999999999999', 16).text).toBe(fa(9999999999999999n));
  });
});
