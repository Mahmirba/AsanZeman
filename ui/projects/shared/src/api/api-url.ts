import { InjectionToken } from '@angular/core';

/** Base of the backend API. Each app's dev server proxies /api to the backend (proxy.conf.json). */
export const API_URL = new InjectionToken<string>('API_URL', {
  providedIn: 'root',
  factory: () => '/api',
});
