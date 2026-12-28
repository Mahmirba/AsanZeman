import { InjectionToken } from '@angular/core';

/**
 * Base of the backend API. It has no default: each app provides it from its own environment file
 * (projects/<app>/src/environments/environment*.ts, `apiUrl`) in its app.config.ts.
 */
export const API_URL = new InjectionToken<string>('API_URL');
