import type { PlatformAccessRequirement } from '@sbui/platform';

/** Route, menu and action policy of the bank panel. The backend checks the same roles again (BRANCH / ADMIN). */
export const BANK_ACCESS = {
  inbox: { roles: ['branch', 'admin'] },
  admin: { roles: ['admin'] },
} as const satisfies Readonly<Record<string, PlatformAccessRequirement>>;
