import { provideTokenAuthentication } from './features/authentication/auth.providers';
import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';

/** Application-wide DI configuration: add API adapters and shared providers here. */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    ...provideTokenAuthentication(),
  ],
};
