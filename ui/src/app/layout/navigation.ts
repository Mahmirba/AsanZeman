import { APP_ACCESS } from '../features/authentication/access-policy';
import type {
  ApplicationShellNavItem,
  ApplicationShellProductIdentity,
} from '@sbui/templates';

/** Application branding shared by the shell header and navigation. */
export const productIdentity = {
  name: "آسان ضمان",
  shortName: "A",
  homePath: '/home',
} satisfies ApplicationShellProductIdentity;

export const systemName = "آسان ضمان";

// Declare menu entries here and keep access requirements aligned with route policy.
export const primaryNavigation: readonly ApplicationShellNavItem[] = [
  { label: 'خانه', path: '/home', icon: 'dashboard', exact: true, access: APP_ACCESS.home },
  { label: 'فضای کاری', path: '/workspace', icon: 'package', exact: true },
];
