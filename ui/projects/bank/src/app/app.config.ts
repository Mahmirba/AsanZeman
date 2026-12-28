import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideAuthorization } from '@sbui/platform/authz';
import { API_URL } from '@asanzeman/shared/api/api-url';
import { environment } from '../environments/environment';
import { authorizationLoader, bankAuthInterceptor } from './auth/bank-session.store';
import { routes } from './app.routes';

/** The bank panel (D59): its own sign-in, session and routes; it shares only the helpers in @asanzeman/shared. */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: API_URL, useValue: environment.apiUrl },
    provideRouter(routes),
    provideAuthorization(authorizationLoader),
    provideHttpClient(withInterceptors([bankAuthInterceptor])),
  ],
};
