import { Routes } from '@angular/router';
import { BANK_ACCESS } from './auth/access-policy';
import { bankAuthGuard, bankGuestGuard } from './auth/bank-session.store';
import { BankLoginPage } from './auth/login.page';
import { AgenciesPage } from './features/admin/agencies.page';
import { ReasonsPage } from './features/admin/reasons.page';
import { QueuePage } from './features/queue/queue.page';
import { ReportPage } from './features/report/report.page';
import { BankShell } from './layout/bank-shell';

const branch = { access: BANK_ACCESS.inbox };
const admin = { access: BANK_ACCESS.admin };

export const routes: Routes = [
  { path: 'login', component: BankLoginPage, canActivate: [bankGuestGuard] },
  {
    path: '',
    component: BankShell,
    canActivate: [bankAuthGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'requests/issuance' },
      { path: 'requests', pathMatch: 'full', redirectTo: 'requests/issuance' },
      { path: 'requests/issuance', component: QueuePage, canActivate: [bankAuthGuard], data: { ...branch, kind: 'ISSUANCE' } },
      { path: 'requests/revocation', component: QueuePage, canActivate: [bankAuthGuard], data: { ...branch, kind: 'REVOCATION' } },
      { path: 'report', component: ReportPage, canActivate: [bankAuthGuard], data: branch },
      { path: 'admin/agencies', component: AgenciesPage, canActivate: [bankAuthGuard], data: admin },
      { path: 'admin/reasons', pathMatch: 'full', redirectTo: 'admin/reasons/issuance' },
      { path: 'admin/reasons/issuance', component: ReasonsPage, canActivate: [bankAuthGuard], data: { ...admin, kind: 'ISSUANCE' } },
      { path: 'admin/reasons/revocation', component: ReasonsPage, canActivate: [bankAuthGuard], data: { ...admin, kind: 'REVOCATION' } },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
