import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';

// Register application-wide providers in app.config.ts; keep bootstrap free of feature logic.
bootstrapApplication(App, appConfig).catch((error: unknown) =>
  console.error(error),
);
