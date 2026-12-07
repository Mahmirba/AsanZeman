import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '@asanzeman/shared/api/api-url';
import type { components } from '@asanzeman/shared/api/schema';

export type AdminAgency = components['schemas']['AdminAgency'];
export type AdminAgencyBody = components['schemas']['AdminAgencyBody'];
export type AdminAgencyProfile = components['schemas']['AdminAgencyProfile'];
export type AdminAgencyRegistration = components['schemas']['AdminAgencyRegistration'];
export type AdminReason = components['schemas']['AdminReason'];
export type AdminReasonBody = components['schemas']['AdminReasonBody'];

/** The admin's reference data: agencies and rejection reasons (every change is audited by the backend). */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);

  agencies(): Observable<AdminAgency[]> {
    return this.http.get<AdminAgency[]>(this.api + '/admin/agencies');
  }

  /** «جستجو» (D61, UC-AZS-7): the agency Yaghut knows under this national ID. */
  lookupAgency(nationalId: string): Observable<AdminAgencyProfile> {
    return this.http.get<AdminAgencyProfile>(this.api + '/admin/agencies/lookup', { params: { nationalId } });
  }

  /** «ثبت» (D61): the agency Yaghut knows, under the next agency code the backend gives it. */
  registerAgency(body: AdminAgencyRegistration): Observable<AdminAgency> {
    return this.http.post<AdminAgency>(this.api + '/admin/agencies', body);
  }

  /** A change to an agency; its code and what Yaghut said about it are kept by the backend. */
  updateAgency(id: string, body: AdminAgencyBody): Observable<AdminAgency> {
    return this.http.put<AdminAgency>(`${this.api}/admin/agencies/${encodeURIComponent(id)}`, body);
  }

  reasons(): Observable<AdminReason[]> {
    return this.http.get<AdminReason[]>(this.api + '/admin/rejection-reasons');
  }

  saveReason(id: string | null, body: AdminReasonBody): Observable<AdminReason> {
    return id
      ? this.http.put<AdminReason>(`${this.api}/admin/rejection-reasons/${encodeURIComponent(id)}`, body)
      : this.http.post<AdminReason>(this.api + '/admin/rejection-reasons', body);
  }
}
