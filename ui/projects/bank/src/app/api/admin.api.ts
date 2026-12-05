import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_URL } from '@asanzeman/shared/api/api-url';
import type { components } from '@asanzeman/shared/api/schema';

export type AdminAgency = components['schemas']['AdminAgency'];
export type AdminAgencyBody = components['schemas']['AdminAgencyBody'];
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

  saveAgency(id: string | null, body: AdminAgencyBody): Observable<AdminAgency> {
    return id
      ? this.http.put<AdminAgency>(`${this.api}/admin/agencies/${encodeURIComponent(id)}`, body)
      : this.http.post<AdminAgency>(this.api + '/admin/agencies', body);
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
