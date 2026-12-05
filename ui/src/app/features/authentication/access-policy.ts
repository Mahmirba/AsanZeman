import type { PlatformAccessRequirement } from '@sbui/platform';

// Product policy is shared by route data, navigation, and action entry points.
/** Shared route, navigation and action policy. The backend enforces authorization independently (AGENCY / CUSTOMER role). */
export const APP_ACCESS = {
  requests: { roles: ['agency'] },
  customerRequests: { roles: ['customer'] },
} as const satisfies Readonly<Record<string, PlatformAccessRequirement>>;
