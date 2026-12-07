import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '@asanzeman/shared/api/api-url';
import type { components, paths } from '@asanzeman/shared/api/schema';
import { pickedDay } from '@asanzeman/shared/day';
import { isoToJalali, normalizeDigits } from '@asanzeman/shared/jalali';

export type BranchRequest = components['schemas']['BranchRequest'];
export type RequestSummary = components['schemas']['RequestSummary'];
export type RequestStatus = components['schemas']['RequestStatus'];
export type ReviewResult = components['responses']['ReviewResult']['content']['application/json'];
export type BranchRequestDetails =
  paths['/branch/requests/{id}']['get']['responses'][200]['content']['application/json'];
export type ReasonKind = 'ISSUANCE' | 'REVOCATION';

export interface BranchRequestPage {
  readonly items: readonly BranchRequest[];
  readonly total: number;
  readonly page: number;
  readonly size: number;
}

export interface RejectionReason {
  readonly id: string;
  readonly text: string;
}

export type RequestType = 'ISSUANCE' | 'REVOCATION';

/** An agency in the report's agency list (GET /branch/agencies). */
export interface AgencyOption {
  readonly code: string;
  readonly name: string;
}

/**
 * The queue, search and report filters (GET /branch/requests). Empty strings and lists mean 'no filter'; no status is
 * the inbox (waiting, in review, in action), and no type means both kinds.
 */
export interface BranchFilters extends Record<string, unknown> {
  status: readonly string[];
  type: readonly string[];
  agency: readonly string[];
  trackingCode: string;
  nationalCode: string;
  customerNumber: string;
  name: string;
  registeredFrom: string;
  registeredTo: string;
}

export const emptyBranchFilters: BranchFilters = {
  status: [],
  type: [],
  agency: [],
  trackingCode: '',
  nationalCode: '',
  customerNumber: '',
  name: '',
  registeredFrom: '',
  registeredTo: '',
};

const textFilters = ['trackingCode', 'nationalCode', 'customerNumber', 'name'] as const;
const dateFilters = ['registeredFrom', 'registeredTo'] as const;
const listFilters = ['status', 'type', 'agency'] as const;

/** A Persian message when the date range is backwards, or null. Dates are picker days (`yyyy-MM-dd`). */
export function branchFilterError(filters: BranchFilters): string | null {
  const from = pickedDay(filters.registeredFrom);
  const to = pickedDay(filters.registeredTo);
  return from && to && from > to ? 'تاریخ شروع نباید بعد از تاریخ پایان باشد.' : null;
}

/** Query parameters for the list and the export: blanks dropped, Latin digits, Jalali dates, 0-based pages. */
export function toBranchParams(filters: BranchFilters, paging?: { page: number; size: number }): HttpParams {
  let params = new HttpParams();
  for (const key of textFilters) {
    const value = normalizeDigits(filters[key].trim());
    if (value) params = params.set(key, value);
  }
  for (const key of dateFilters) {
    const jalali = isoToJalali(pickedDay(filters[key]));
    if (jalali) params = params.set(key, jalali);
  }
  for (const key of listFilters) {
    for (const value of filters[key] ?? []) params = params.append(key, value);
  }
  if (paging) params = params.set('page', Math.max(0, paging.page - 1)).set('size', paging.size);
  return params;
}

/** The branch's work on requests (4.1, 4.2, 4.4). */
@Injectable({ providedIn: 'root' })
export class BranchRequestsApi {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

  private url(id: string, step = ''): string {
    return `${this.api}/branch/requests/${encodeURIComponent(id)}${step ? '/' + step : ''}`;
  }

  list(filters: BranchFilters, page: number, size: number): Observable<BranchRequestPage> {
    return this.http.get<BranchRequestPage>(this.api + '/branch/requests', { params: toBranchParams(filters, { page, size }) });
  }

  /** The bank report: the same search as a CSV file built by the server (D42). */
  exportCsv(filters: BranchFilters): Observable<Blob> {
    return this.http.get(this.api + '/branch/requests/export', { params: toBranchParams(filters), responseType: 'blob' });
  }

  /** Code and name of every agency, for the report's agency list. */
  agencies(): Observable<AgencyOption[]> {
    return this.http.get<AgencyOption[]>(this.api + '/branch/agencies');
  }

  details(id: string): Observable<BranchRequestDetails> {
    return this.http.get<BranchRequestDetails>(this.url(id));
  }

  reasons(kind: ReasonKind): Observable<RejectionReason[]> {
    return this.http.get<RejectionReason[]>(this.api + '/branch/rejection-reasons', { params: { kind } });
  }

  /** «اقدام»: take the request. */
  take(id: string): Observable<ReviewResult> {
    return this.http.post<ReviewResult>(this.url(id, 'lock'), {});
  }

  approve(id: string): Observable<ReviewResult> {
    return this.http.post<ReviewResult>(this.url(id, 'approve'), {});
  }

  reject(id: string, reasonId: string, comment: string): Observable<ReviewResult> {
    return this.http.post<ReviewResult>(this.url(id, 'reject'), { reasonId, comment });
  }

  issue(id: string, guaranteeNumber: string): Observable<ReviewResult> {
    return this.http.post<ReviewResult>(this.url(id, 'issue'), { guaranteeNumber });
  }

  /** «انصراف از درخواست» or «لغو اقدام» (D44): back to the queue. */
  abandon(id: string): Observable<ReviewResult> {
    return this.http.post<ReviewResult>(this.url(id, 'abandon'), {});
  }

  completeRevocation(id: string): Observable<ReviewResult> {
    return this.http.post<ReviewResult>(this.url(id, 'complete-revocation'), {});
  }

  /** Admin only: free a request whoever holds it; the reason is audited. */
  forceRelease(id: string, reason: string): Observable<ReviewResult> {
    return this.http.post<ReviewResult>(this.url(id, 'force-release'), { reason });
  }
}
