const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
const arabicDigits = '٠١٢٣٤٥٦٧٨٩';

/** Latin digits for Persian and Arabic-Indic ones; everything else is untouched. */
export function normalizeDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/gu, (digit) => {
    const persian = persianDigits.indexOf(digit);
    return String(persian >= 0 ? persian : arabicDigits.indexOf(digit));
  });
}

/** A Jalali date as the API writes it: `yyyy/MM/dd` with a real month and day (the 31st only in the first six months). */
export function isJalaliDate(value: string): boolean {
  const match = /^(\d{4})\/(\d{2})\/(\d{2})$/u.exec(normalizeDigits(value.trim()));
  if (!match) return false;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= (month <= 6 ? 31 : 30);
}
