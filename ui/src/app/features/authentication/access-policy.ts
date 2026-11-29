import type { PlatformAccessRequirement } from '@sbui/platform';

// Product policy is shared by route data, navigation, and action entry points.
/** Shared route, navigation and action policy. Backend APIs must enforce authorization independently. */
export const APP_ACCESS = {
  home: {},
  masterData: {
    roles: ['admin'],
    permissions: [{ permission: 'master-data:view' }],
  },
  admin: { roles: ['admin'], permissions: [{ permission: 'system:admin' }] },
  create: { permissions: [{ permission: 'master-data:create' }] },
  update: { permissions: [{ permission: 'master-data:update' }] },
  delete: { permissions: [{ permission: 'master-data:delete' }] },
  export: { permissions: [{ permission: 'master-data:export' }] },
} as const satisfies Readonly<Record<string, PlatformAccessRequirement>>;
