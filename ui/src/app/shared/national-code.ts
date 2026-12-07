import { normalizeDigits } from './jalali';

/** The Iranian national code rule (D30): 10 digits, not all the same digit, and a valid check digit. */
export function isIranianNationalCode(value: string): boolean {
  const code = normalizeDigits(value.trim());
  if (!/^\d{10}$/u.test(code) || /^(\d)\1{9}$/u.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(code[i]) * (10 - i);
  const remainder = sum % 11;
  const check = Number(code[9]);
  return remainder < 2 ? check === remainder : check === 11 - remainder;
}
