import { AREA_CAPABILITY, EXTENSION_TYPE } from '@lowcodejs/shared'

import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'

// The same stack on the tool's three routes.
export const generateTestDataGuards = [
  AuthenticationMiddleware.hook({ optional: false }),
  // Inserts up to 1 M rows into the table the body names, by `_id`,
  // without `TableAccessMiddleware`. The capability belongs to the tool:
  // with `MANAGE_TOOLS` whoever only needed to export a table also got
  // the right to fill other people's tables.
  PermissionMiddleware.hook(AREA_CAPABILITY.USE_TEST_DATA_GENERATOR),
  ExtensionActiveMiddleware.hook({
    pkg: 'core',
    type: EXTENSION_TYPE.TOOL,
    extensionId: 'generate-test-data',
  }),
]
