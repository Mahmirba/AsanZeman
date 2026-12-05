import { HttpErrorResponse } from '@angular/common/http';

/** The Persian `detail` of an RFC 7807 problem response (D48), or null when the error carries none. */
export function problemDetail(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  const detail: unknown = error.error?.detail;
  return typeof detail === 'string' && detail.trim() ? detail : null;
}

/** The machine-readable problem `code` (for example `request.duplicate-registration`), or null. */
export function problemCode(error: unknown): string | null {
  if (!(error instanceof HttpErrorResponse)) return null;
  const code: unknown = error.error?.code;
  return typeof code === 'string' && code ? code : null;
}
