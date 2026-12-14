import { linkOptions } from '@tanstack/react-router'

import type { SetupStep } from '@lowcodejs/shared'

/**
 * The route of each setup step, checked against the route tree: a renamed step
 * breaks the build instead of redirecting to a page that does not exist.
 */
export const SETUP_STEP_LINKS = {
  admin: linkOptions({ to: '/setup/admin' }),
  name: linkOptions({ to: '/setup/name' }),
  database: linkOptions({ to: '/setup/database' }),
  storage: linkOptions({ to: '/setup/storage' }),
  logos: linkOptions({ to: '/setup/logos' }),
  upload: linkOptions({ to: '/setup/upload' }),
  paging: linkOptions({ to: '/setup/paging' }),
  email: linkOptions({ to: '/setup/email' }),
} as const satisfies Record<SetupStep, unknown>
