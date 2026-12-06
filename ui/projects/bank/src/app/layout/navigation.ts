import type { ApplicationShellNavItem, ApplicationShellProductIdentity } from '@sbui/templates';
import { BANK_ACCESS } from '../auth/access-policy';

export const productIdentity = {
  name: 'آسان ضمان',
  shortName: 'A',
  homePath: '/requests/issuance',
} satisfies ApplicationShellProductIdentity;

export const systemName = 'آسان ضمان - پنل بانک';

/** The menu (LAD 2-2: review, report, base data); each entry carries the same access rule as its route. */
export const primaryNavigation: readonly ApplicationShellNavItem[] = [
  { label: 'بررسی درخواست صدور', path: '/requests/issuance', icon: 'package', exact: true, access: BANK_ACCESS.inbox },
  { label: 'بررسی درخواست ابطال', path: '/requests/revocation', icon: 'refresh', exact: true, access: BANK_ACCESS.inbox },
  { label: 'گزارش درخواست‌ها', path: '/report', icon: 'checklist', exact: true, access: BANK_ACCESS.inbox },
  {
    label: 'اطلاعات پایه',
    icon: 'shield',
    access: BANK_ACCESS.admin,
    children: [
      { label: 'آژانس‌های هواپیمایی مجاز', path: '/admin/agencies', icon: 'users', exact: true, access: BANK_ACCESS.admin },
      { label: 'دلایل رد درخواست صدور', path: '/admin/reasons/issuance', icon: 'checklist', exact: true, access: BANK_ACCESS.admin },
      { label: 'دلایل رد درخواست ابطال', path: '/admin/reasons/revocation', icon: 'checklist', exact: true, access: BANK_ACCESS.admin },
    ],
  },
];
