/**
 * Settings of the public app for `ng build public` (the production build). Set `apiUrl` to the backend's API address
 * before building: `'/api'` when the app is served behind the same proxy as the backend, or a full address such as
 * `'https://asanzeman.example/api'` when the backend is elsewhere (it must then allow this app's origin, CORS).
 */
export const environment = {
  production: true,
  apiUrl: '/api',
};