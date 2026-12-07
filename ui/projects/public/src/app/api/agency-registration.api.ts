import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import type { ChoiceOption } from '@sbui/forms';
import { API_URL } from '../features/authentication/current-user.store';
import type { components } from '@asanzeman/shared/api/schema';

export type RegisterBody = components['schemas']['RegisterRequestBody'];
export type RegisteredRequest = components['schemas']['RegisteredRequest'];

/** The customer Yaghut returned for the national code (POST /agency/customers/lookup). */
export interface LookupCustomer {
  readonly cif?: string;
  readonly nationalCode?: string;
  readonly fullName?: string;
  readonly birthDate?: string;
  readonly mobile?: string;
}

/** An open branch (GET /agency/branches). */
export interface BranchSummary {
  readonly code?: string;
  readonly name?: string;
  readonly city?: string;
}

/** The autocomplete's option for a branch: its code is the value, name and city are the label. */
export function branchOption(branch: BranchSummary): ChoiceOption<string> {
  const code = branch.code ?? '';
  const label = [branch.name, branch.city].filter((part) => part).join(' - ');
  return { value: code, label: label ? `${label} (${code})` : code };
}

@Injectable({ providedIn: 'root' })
export class AgencyRegistrationApi {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

  lookupCustomer(nationalCode: string): Observable<LookupCustomer> {
    return this.http.post<LookupCustomer>(this.api + '/agency/customers/lookup', { nationalCode });
  }

  branches(query: string): Observable<readonly ChoiceOption<string>[]> {
    const params = query.trim() ? new HttpParams().set('q', query.trim()) : undefined;
    return this.http
      .get<readonly BranchSummary[]>(this.api + '/agency/branches', { params })
      .pipe(map((branches) => branches.map(branchOption)));
  }

  register(body: RegisterBody): Observable<RegisteredRequest> {
    return this.http.post<RegisteredRequest>(this.api + '/agency/requests', body);
  }
}
