import { Routes } from '@angular/router';
import { APP_ACCESS } from './features/authentication/access-policy';
import { authGuard, guestGuard } from './features/authentication/current-user.store';
import { AuthenticationPage } from './features/authentication/authentication.page';
import { ApplicationShell } from './layout/application-shell';
import { CustomerLoginPage } from './features/customer/customer-login.page';
import { CustomerRequestsPage } from './features/customer/requests/customer-requests.page';
import { RequestsPage } from './features/requests/requests.page';
import { RegisterPage } from './features/requests/register-page/register.page';
import { RevocationPage } from './features/requests/revocation/revocation.page';

// Register feature routes here; pair protected routes with centralized authorization metadata.
const applicationRoutes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'requests' },
  { path: 'requests', component: RequestsPage, canActivate: [authGuard], data: { access: APP_ACCESS.requests } },
  { path: 'register', component: RegisterPage, canActivate: [authGuard], data: { access: APP_ACCESS.requests } },
  { path: 'revocation', component: RevocationPage, canActivate: [authGuard], data: { access: APP_ACCESS.requests } },
  { path: 'customer', pathMatch: 'full', redirectTo: 'customer/requests' },
  { path: 'customer/requests', component: CustomerRequestsPage, canActivate: [authGuard], data: { access: APP_ACCESS.customerRequests } },
];

export const routes: Routes = [
  { path: 'login', component: AuthenticationPage, canActivate: [guestGuard] },
  { path: 'customer/login', component: CustomerLoginPage, canActivate: [guestGuard] },
  {
    path: '',
    component: ApplicationShell,
    canActivate: [authGuard],
    children: applicationRoutes,
  },
  { path: '**', redirectTo: 'login' },
];
