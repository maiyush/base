import { AREA_CAPABILITY, EXTENSION_TYPE } from '@lowcodejs/shared'

import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'

/**
 * The guard stack of the tool's routes: authenticated, with
 * `USE_INSTALLATION_IMPORT`, and with the extension active. The three controllers
 * (`connections`, `jobs`, `plans`) declared it in full -- and changing only one
 * of them would leave a route of the same tool with a different guard from its siblings, with
 * nothing warning.
 *
 * The capability belongs to the tool. With `MANAGE_TOOLS` this came along with
 * the other four tools: connecting to an arbitrary Mongo, pointing the plan at
 * the `users` collection and reading the raw documents in the dry-run was the same right as
 * whoever only needed to clone a table.
 */
export const installationImportGuards = [
  AuthenticationMiddleware.hook({ optional: false }),
  PermissionMiddleware.hook(AREA_CAPABILITY.USE_INSTALLATION_IMPORT),
  ExtensionActiveMiddleware.hook({
    pkg: 'core',
    type: EXTENSION_TYPE.TOOL,
    extensionId: 'installation-import',
  }),
]
