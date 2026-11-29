/**
 * The day (`yyyy-MM-dd`, Gregorian) a date picker holds, or '' when it holds none.
 *
 * The sbui date picker reports `{ iso, display }`, where `display` is in the picker's own calendar. Everything
 * the application does with a picked day starts from `iso`; a plain string (a value written into the picker, or
 * a stored filter) is taken as the day itself.
 */
export function pickedDay(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value !== null && typeof value === 'object' && 'iso' in value && typeof value.iso === 'string') return value.iso.trim();
  return '';
}
