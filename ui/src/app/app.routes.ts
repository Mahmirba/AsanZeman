import { Routes } from '@angular/router';
import { APP_ACCESS } from './features/authentication/access-policy';
import { authGuard, guestGuard } from './features/authentication/current-user.store';
import { AuthenticationPage } from './features/authentication/authentication.page';
import { HomePage } from './features/home/home.page';
import { ApplicationShell } from './layout/application-shell';
import { WorkspacePage } from './features/workspace/workspace.page';

// Register feature routes here; pair protected routes with centralized authorization metadata.
const applicationRoutes: Routes = [
  { path: 'workspace', component: WorkspacePage, canActivate: [authGuard] },
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  { path: 'home', component: HomePage, canActivate: [authGuard], data: { access: APP_ACCESS.home } },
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
