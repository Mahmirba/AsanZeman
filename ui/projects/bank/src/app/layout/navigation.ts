import type { ApplicationShellNavItem, ApplicationShellProductIdentity } from '@sbui/templates';
import { BANK_ACCESS } from '../auth/access-policy';

export const productIdentity = {
  name: 'آسان ضمان',
  shortName: 'A',
  homePath: '/requests',
} satisfies ApplicationShellProductIdentity;

export const systemName = 'آسان ضمان - پنل بانک';

/** The menu; each entry carries the same access rule as its route. */
export const primaryNavigation: readonly ApplicationShellNavItem[] = [
  { label: 'کارتابل شعبه', path: '/requests', icon: 'package', exact: true, access: BANK_ACCESS.inbox },
  {
    label: 'مدیریت',
    icon: 'shield',
    access: BANK_ACCESS.admin,
    children: [
      { label: 'آژانس‌ها', path: '/admin/agencies', icon: 'users', exact: true, access: BANK_ACCESS.admin },
      { label: 'دلایل رد', path: '/admin/reasons', icon: 'checklist', exact: true, access: BANK_ACCESS.admin },
    ],
  },
];
