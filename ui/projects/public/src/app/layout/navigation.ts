import { APP_ACCESS } from '../features/authentication/access-policy';
import type {
  ApplicationShellNavItem,
  ApplicationShellProductIdentity,
} from '@sbui/templates';

/** Application branding shared by the shell header and navigation. */
export const productIdentity = {
  name: "آسان ضمان",
  shortName: "A",
  homePath: '/requests',
} satisfies ApplicationShellProductIdentity;

export const systemName = "آسان ضمان";

// Declare menu entries here and keep access requirements aligned with route policy.
export const primaryNavigation: readonly ApplicationShellNavItem[] = [
  { label: 'ثبت درخواست صدور', path: '/register', icon: 'plus', exact: true, access: APP_ACCESS.requests },
  { label: 'ثبت درخواست ابطال', path: '/revocation', icon: 'refresh', exact: true, access: APP_ACCESS.requests },
  { label: 'پیگیری درخواست‌ها', path: '/requests', icon: 'package', exact: true, access: APP_ACCESS.requests },
  { label: 'تکمیل / پیگیری درخواست', path: '/customer/requests', icon: 'package', exact: true, access: APP_ACCESS.customerRequests },
];
