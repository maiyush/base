import { EXTENSION_TYPE, ROLE } from '@lowcodejs/shared'

import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'

/**
 * The guard stack of the tool's three routes: signed in, MASTER or
 * ADMINISTRATOR, and the extension on. One list, so no route of the tool ends
 * up guarded unlike its siblings.
 */
export const docTranscriptionGuards = [
  AuthenticationMiddleware.hook({ optional: false }),
  RoleMiddleware.hook([ROLE.MASTER, ROLE.ADMINISTRATOR]),
  ExtensionActiveMiddleware.hook({
    pkg: 'core',
    type: EXTENSION_TYPE.TOOL,
    extensionId: 'doc-transcription',
  }),
]
