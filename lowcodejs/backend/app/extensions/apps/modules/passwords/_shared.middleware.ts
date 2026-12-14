import { AREA_CAPABILITY, EXTENSION_TYPE } from '@lowcodejs/shared'

import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'

/**
 * The guard stack of the eight routes of the module.
 *
 * They used to check **only the session**. Any signed-in account entered the
 * module, and since `canView` opened every non-private channel, entering was
 * reading the vault. Fine-grained access stays per channel (owner/member), in
 * the use-cases; what was missing was the door.
 *
 * Its own capability, and not `MANAGE_TOOLS`: opening the vault is not
 * administering the extension registry, and whoever administers extensions
 * should not get the passwords as a bonus. One capability for the whole
 * module, and not one per route -- reading and managing a channel are the two
 * halves of the same vault.
 */
export const passwordsGuards = [
  AuthenticationMiddleware.hook({ optional: false }),
  PermissionMiddleware.hook(AREA_CAPABILITY.USE_PASSWORD_VAULT),
  ExtensionActiveMiddleware.hook({
    pkg: 'apps',
    type: EXTENSION_TYPE.MODULE,
    extensionId: 'passwords',
  }),
]
