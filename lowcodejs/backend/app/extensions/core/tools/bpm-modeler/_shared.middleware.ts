import { AREA_CAPABILITY, EXTENSION_TYPE } from '@lowcodejs/shared'

import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'

/**
 * The guard stack of every route of the tool. The tool creates tables and
 * writes code that runs on the server: its own capability, like the other
 * tools (`MANAGE_TOOLS` only administers the extension registry).
 */
export const bpmModelerGuards = [
  AuthenticationMiddleware.hook({ optional: false }),
  PermissionMiddleware.hook(AREA_CAPABILITY.USE_BPM_MODELER),
  ExtensionActiveMiddleware.hook({
    pkg: 'core',
    type: EXTENSION_TYPE.TOOL,
    extensionId: 'bpm-modeler',
  }),
]
