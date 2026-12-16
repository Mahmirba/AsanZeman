import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '../features/authentication/current-user.store';
import type { components } from '@asanzeman/shared/api/schema';
import type { RequestSummary } from './agency-requests.api';

export type InquiryRun = components['schemas']['InquiryRun'];
/** The customer's own request, with the collateral they chose (empty until they choose it). */
export type CustomerRequestDetails = components['schemas']['CustomerRequestDetails'];
export interface CustomerTerms {
  readonly issuanceFee: number;
}
export type InquiryType = InquiryRun['inquiries'][number]['type'];
export type InquiryResult = InquiryRun['inquiries'][number];

/** A deposit the customer may offer (GET /customer/requests/{id}/deposits); `allowedFor` lists what it may be used for. */
export interface Deposit {
  readonly number: string;
  readonly priceClass: 'CHEAP' | 'EXPENSIVE';
  /** Whole rials, read live and never stored. */
  readonly availableBalance: number;
  readonly allowedFor: readonly ('CASH' | 'PLEDGE')[];
}

/** POST /customer/requests/{id}/collateral body: the cash share (20 to 100, steps of 10) and the deposits, in the order selected. */
export interface CollateralChoice {
  readonly cashPercent: number;
  readonly cashDeposits: readonly string[];
  readonly pledgeDeposits: readonly string[];
}

export interface CollateralAllocation {
  readonly depositNumber?: string;
  readonly kind?: 'CASH' | 'PLEDGE';
  readonly priceClass?: 'CHEAP' | 'EXPENSIVE';
  readonly sharePercent?: number;
  readonly factor?: number;
  readonly allocated?: number;
  readonly collateral?: number;
}

/** The calculated and saved collateral. */
export interface CollateralResult {
  readonly cash: number;
  readonly pledgeBase: number;
  readonly totalCollateral: number;
  readonly allocations: readonly CollateralAllocation[];
}

export interface SubmitResult {
  readonly status: 'PENDING_BRANCH_REVIEW';
  readonly statusLabel: string;
}

/** The customer's own requests. The customer is the token's subject, never a parameter. */
@Injectable({ providedIn: 'root' })
export class CustomerRequestsApi {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

  /** Every request made for the customer, newest first (there is no paging in the contract). */
  list(): Observable<RequestSummary[]> {
    return this.http.get<RequestSummary[]>(this.api + '/customer/requests');
  }

  details(id: string): Observable<CustomerRequestDetails> {
    return this.http.get<CustomerRequestDetails>(`${this.api}/customer/requests/${encodeURIComponent(id)}`);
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

  /** What «شرایط و ضوابط» shows: the issuance fee in rials, from the server's setting (D68). */
  terms(): Observable<CustomerTerms> {
    return this.http.get<CustomerTerms>(`${this.api}/customer/terms`);
  }

  /** The request's latest run, in every status (D67); null (204) before the first run. */
  latestInquiryRun(requestId: string): Observable<InquiryRun | null> {
    return this.http.get<InquiryRun | null>(`${this.api}/customer/requests/${encodeURIComponent(requestId)}/inquiries/latest`);
  }

  /** The deposits the customer may offer, with their balances now. 409 unless every inquiry passed. */
  deposits(requestId: string): Observable<Deposit[]> {
    return this.http.get<Deposit[]>(`${this.api}/customer/requests/${encodeURIComponent(requestId)}/deposits`);
  }

  /** Calculate from today's balances and save the choice (it replaces any earlier one). */
  chooseCollateral(requestId: string, choice: CollateralChoice): Observable<CollateralResult> {
    return this.http.post<CollateralResult>(`${this.api}/customer/requests/${encodeURIComponent(requestId)}/collateral`, choice);
  }

  /** Send the request to the branch. */
  submit(requestId: string): Observable<SubmitResult> {
    return this.http.post<SubmitResult>(`${this.api}/customer/requests/${encodeURIComponent(requestId)}/submit`, {});
  }
}
