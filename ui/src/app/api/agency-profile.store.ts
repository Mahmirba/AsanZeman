import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { API_URL } from '../features/authentication/current-user.store';

/** The agency's name and 4-digit code (GET /agency/profile), shown at the top of every page. */
export interface AgencyProfile {
  readonly name?: string;
  readonly code?: string;
}

@Injectable({ providedIn: 'root' })
export class AgencyProfileStore {
  private readonly http = inject(HttpClient);
  private readonly api = inject(API_URL);
  private readonly state = signal<AgencyProfile | null>(null);
  private loading = false;

  readonly profile = this.state.asReadonly();

  /** Fetch the profile once; a failure leaves the header on the name from the token. */
  ensureLoaded(): void {
    if (this.state() || this.loading) return;
    this.loading = true;
    this.http.get<AgencyProfile>(this.api + '/agency/profile').subscribe({
      next: (profile) => {
        this.state.set(profile);
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      },
    });
  }

  clear(): void {
    this.state.set(null);
  }
}
