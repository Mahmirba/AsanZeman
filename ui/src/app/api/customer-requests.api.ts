import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../features/authentication/current-user.store';
import type { components } from './schema';
import type { RequestDetails, RequestSummary } from './agency-requests.api';

export type InquiryRun = components['schemas']['InquiryRun'];
export type InquiryType = InquiryRun['inquiries'][number]['type'];
export type InquiryResult = InquiryRun['inquiries'][number];

/** The customer's own requests. The customer is the token's subject, never a parameter. */
@Injectable({ providedIn: 'root' })
export class CustomerRequestsApi {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

  /** Every request made for the customer, newest first (there is no paging in the contract). */
  list(): Observable<RequestSummary[]> {
    return this.http.get<RequestSummary[]>(this.api + '/customer/requests');
  }

  details(id: string): Observable<RequestDetails> {
    return this.http.get<RequestDetails>(`${this.api}/customer/requests/${encodeURIComponent(id)}`);
  }

  /** Start the inquiries in the background (202); a second start while one runs returns that run. */
  startInquiries(requestId: string): Observable<InquiryRun> {
    return this.http.post<InquiryRun>(`${this.api}/customer/requests/${encodeURIComponent(requestId)}/inquiries`, {});
  }

  inquiryRun(requestId: string, runId: string): Observable<InquiryRun> {
    return this.http.get<InquiryRun>(
      `${this.api}/customer/requests/${encodeURIComponent(requestId)}/inquiries/${encodeURIComponent(runId)}`,
    );
  }
}
