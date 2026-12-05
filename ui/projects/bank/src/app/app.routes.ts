import { Routes } from '@angular/router';
import { BANK_ACCESS } from './auth/access-policy';
import { bankAuthGuard, bankGuestGuard } from './auth/bank-session.store';
import { BankLoginPage } from './auth/login.page';
import { AgenciesPage } from './features/admin/agencies.page';
import { ReasonsPage } from './features/admin/reasons.page';
import { InboxPage } from './features/inbox/inbox.page';
import { BankShell } from './layout/bank-shell';

export const routes: Routes = [
  { path: 'login', component: BankLoginPage, canActivate: [bankGuestGuard] },
  {
    path: '',
    component: BankShell,
    canActivate: [bankAuthGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'requests' },
      { path: 'requests', component: InboxPage, canActivate: [bankAuthGuard], data: { access: BANK_ACCESS.inbox } },
      { path: 'admin/agencies', component: AgenciesPage, canActivate: [bankAuthGuard], data: { access: BANK_ACCESS.admin } },
      { path: 'admin/reasons', component: ReasonsPage, canActivate: [bankAuthGuard], data: { access: BANK_ACCESS.admin } },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
