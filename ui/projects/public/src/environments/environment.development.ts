/**
 * Settings of the public app for `ng serve public` and `ng build public -c development`; Angular puts this file in place of
 * environment.ts (angular.json, fileReplacements). `'/api'` goes through the dev server's proxy (proxy.conf.json) to
 * the backend on localhost:8080; a full address calls the backend directly (it must then allow this origin, CORS).
 */
export const environment = {
  production: false,
  apiUrl: '/api',
};