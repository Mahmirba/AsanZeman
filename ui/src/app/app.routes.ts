import { Routes } from '@angular/router';
import { APP_ACCESS } from './features/authentication/access-policy';
import { authGuard, guestGuard } from './features/authentication/current-user.store';
import { AuthenticationPage } from './features/authentication/authentication.page';
import { ApplicationShell } from './layout/application-shell';
import { RequestsPage } from './features/requests/requests.page';
import { RegisterRequestPage } from './features/requests/register/register-request.page';
import { RequestDetailsPage } from './features/requests/details/request-details.page';

// Register feature routes here; pair protected routes with centralized authorization metadata.
const applicationRoutes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'requests' },
  { path: 'requests/new', component: RegisterRequestPage, canActivate: [authGuard], data: { access: APP_ACCESS.requests } },
  { path: 'requests/:id', component: RequestDetailsPage, canActivate: [authGuard], data: { access: APP_ACCESS.requests } },
  { path: 'requests', component: RequestsPage, canActivate: [authGuard], data: { access: APP_ACCESS.requests } },
];

export const routes: Routes = [
  { path: 'login', component: AuthenticationPage, canActivate: [guestGuard] },
  {
    path: '',
    component: ApplicationShell,
    canActivate: [authGuard],
    children: applicationRoutes,
  },
  { path: '**', redirectTo: 'login' },
];
