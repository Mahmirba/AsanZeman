import { normalizeDigits } from './jalali';

/** The largest amount (in rials) the API can be given as a JSON number without losing digits. */
export const MAX_AMOUNT = Number.MAX_SAFE_INTEGER;

const rialsFormat = new Intl.NumberFormat('fa-IR');
const separators = /[,٬،\s]/gu;

/** The digits of what a user typed or pasted (any digit script, any thousands separator), as Latin digits. */
export function amountDigits(text: string): string {
  return normalizeDigits(text).replace(separators, '');
}

/** The amount as a number, or null when the text is empty, not a whole number, zero, or beyond `MAX_AMOUNT`. */
export function parseAmount(text: string): number | null {
  const digits = amountDigits(text);
  if (!/^\d+$/u.test(digits)) return null;
  const value = Number(digits);
  return value > 0 && value <= MAX_AMOUNT ? value : null;
}

/** An amount for display: Persian digits with the thousands separator, or '' when there is none. */
export function formatRials(amount: number | undefined | null): string {
  return amount === undefined || amount === null ? '' : rialsFormat.format(amount);
}

/**
 * The text of an amount field after the user typed: digits grouped by thousands (Persian digits and separator),
 * and where the caret should be so that it stays after the same digit. Anything that is not a digit is dropped.
 */
export function formatAmountInput(raw: string, caret: number): { text: string; caret: number } {
  const digitsBeforeCaret = amountDigits(raw.slice(0, caret)).replace(/\D/gu, '').length;
  const digits = amountDigits(raw).replace(/\D/gu, '').replace(/^0+(?=\d)/u, '');
  if (!digits) return { text: '', caret: 0 };
  const text = rialsFormat.format(BigInt(digits));
  // walk the formatted text until the same number of digits has been passed
  let seen = 0;
  let position = 0;
  while (position < text.length && seen < Math.min(digitsBeforeCaret, digits.length)) {
    if (/[۰-۹]/u.test(text[position])) seen++;
    position++;
  }
  return { text, caret: position };
}
