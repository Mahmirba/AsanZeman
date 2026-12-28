import { provideTokenAuthentication } from './features/authentication/auth.providers';
import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { API_URL } from '@asanzeman/shared/api/api-url';
import { environment } from '../environments/environment';
import { routes } from './app.routes';

/** Application-wide DI configuration: add API adapters and shared providers here. */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: API_URL, useValue: environment.apiUrl },
    provideRouter(routes),
    ...provideTokenAuthentication(),
  ],
};
