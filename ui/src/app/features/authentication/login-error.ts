import { HttpErrorResponse } from '@angular/common/http';

const fallback = 'ورود ناموفق بود. اطلاعات حساب را بررسی کنید و دوباره تلاش کنید.';
const unavailable = 'سامانه در دسترس نیست. بعداً تلاش کنید.';

/** The backend answers errors as RFC 7807 problems whose Persian `detail` is already user-facing (D48). */
export function loginErrorMessage(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return fallback;
  if (error.status === 0 || error.status >= 500) return unavailable;
  const detail: unknown = error.error?.detail;
  return typeof detail === 'string' && detail.trim() ? detail : fallback;
}
