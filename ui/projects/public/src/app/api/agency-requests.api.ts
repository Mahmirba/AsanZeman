import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../features/authentication/current-user.store';
import { pickedDay } from '@asanzeman/shared/day';
import { isoToJalali, normalizeDigits } from '@asanzeman/shared/jalali';
import type { components } from '@asanzeman/shared/api/schema';

export type RequestSummary = components['schemas']['RequestSummary'];
export type RequestPage = components['schemas']['RequestPage'];
export type RequestType = NonNullable<RequestSummary['type']>;
export type RequestStatus = NonNullable<RequestSummary['status']>;

/** The tracking-list filters (GET /agency/requests). Empty strings mean 'no filter'. */
export interface AgencyRequestFilters extends Record<string, string | readonly string[] | undefined> {
  nationalCode: string;
  customerNumber: string;
  trackingCode: string;
  name: string;
  type: '' | RequestType;
  registeredFrom: string;
  registeredTo: string;
  /** The statuses to show, or '' for all; the revocation page asks for the issued guarantees (D64, D65). */
  status?: '' | RequestStatus | readonly RequestStatus[];
}

export const emptyFilters: AgencyRequestFilters = {
  nationalCode: '',
  customerNumber: '',
  trackingCode: '',
  name: '',
  type: '',
  registeredFrom: '',
  registeredTo: '',
};

const textFilters = ['nationalCode', 'customerNumber', 'trackingCode', 'name'] as const;
const dateFilters = ['registeredFrom', 'registeredTo'] as const;

/** A Persian message when the date range is backwards, or null when the filters are fine. Dates are picker days (`yyyy-MM-dd`). */
export function filterError(filters: AgencyRequestFilters): string | null {
  const registeredFrom = pickedDay(filters.registeredFrom);
  const registeredTo = pickedDay(filters.registeredTo);
  return registeredFrom && registeredTo && registeredFrom > registeredTo
    ? 'تاریخ شروع نباید بعد از تاریخ پایان باشد.'
    : null;
}

/** Query parameters for the list and the CSV export: blanks are dropped, digits are Latin, picker days become Jalali. */
export function toParams(filters: AgencyRequestFilters, paging?: { page: number; size: number }): HttpParams {
  let params = new HttpParams();
  for (const key of textFilters) {
    const value = normalizeDigits(filters[key].trim());
    if (value) params = params.set(key, value);
  }
  for (const key of dateFilters) {
    const jalali = isoToJalali(pickedDay(filters[key]));
    if (jalali) params = params.set(key, jalali);
  }
  if (filters.type) params = params.append('type', filters.type);
  for (const status of typeof filters.status === 'string' ? [filters.status].filter(Boolean) : (filters.status ?? [])) {
    params = params.append('status', status);
  }
  // The grid counts pages from 1; the API counts from 0.
  if (paging) params = params.set('page', Math.max(0, paging.page - 1)).set('size', paging.size);
  return params;
}

@Injectable({ providedIn: 'root' })
export class AgencyRequestsApi {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

  list(filters: AgencyRequestFilters, page: number, size: number): Observable<RequestPage> {
    return this.http.get<RequestPage>(this.api + '/agency/requests', { params: toParams(filters, { page, size }) });
  }

  /** The same search as a CSV file, built by the server (UTF-8 with BOM, D42). */
  exportCsv(filters: AgencyRequestFilters): Observable<Blob> {
    return this.http.get(this.api + '/agency/requests/export', { params: toParams(filters), responseType: 'blob' });
  }
}

export type RequestDetails = components['schemas']['RequestDetails'];
export type CancelResult = components['schemas']['CancelResult'];

@Injectable({ providedIn: 'root' })
export class AgencyRequestDetailsApi {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

  details(id: string): Observable<RequestDetails> {
    return this.http.get<RequestDetails>(`${this.api}/agency/requests/${encodeURIComponent(id)}`);
  }

  /** Cancel before the branch acts, or ask for a revocation after (D11); the server decides which. */
  cancel(id: string): Observable<CancelResult> {
    return this.http.post<CancelResult>(`${this.api}/agency/requests/${encodeURIComponent(id)}/cancel`, {});
  }
}
