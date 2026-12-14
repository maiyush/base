import { AREA_CAPABILITY, EXTENSION_TYPE } from '@lowcodejs/shared'

import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'

// The extension guard is written out in each stack: the OpenAPI and authz
// readers resolve one level of constant, not a constant inside another.

// Reading the catalog is for any authenticated user: the screen lists the apps in
// read mode even for whoever cannot install.
export const repositoryReadGuards = [
  AuthenticationMiddleware.hook({ optional: false }),
  ExtensionActiveMiddleware.hook({
    pkg: 'core',
    type: EXTENSION_TYPE.MODULE,
    extensionId: 'repository',
  }),
]

// Publishing the catalog is a **public** read, without authentication: the consumer is
// the backend of another installation, which arrives without a cookie and without an
// environment header. It was public before too — through the row route with a PUBLIC
// binding —, with the difference that there it depended on the operator getting the
// configuration right by hand.
//
// What comes out of here is only rows with the native `status` `published`, and only the
// keys of `PUBLIC_FIELD_SLUGS`.
export const repositoryPublishGuards = [
  ExtensionActiveMiddleware.hook({
    pkg: 'core',
    type: EXTENSION_TYPE.MODULE,
    extensionId: 'repository',
  }),
]

// Install and import a package: the use-case calls the table import use-case
// internally, and that is why it requires the same capability as the import route. With
// `MANAGE_TOOLS` -- which since migration 53 means only administering the extension
// registry -- the install was the back door of the import: it created tables
// without `USE_TABLE_IMPORT_EXPORT`.
export const repositoryInstallGuards = [
  AuthenticationMiddleware.hook({ optional: false }),
  PermissionMiddleware.hook(AREA_CAPABILITY.USE_TABLE_IMPORT_EXPORT),
  ExtensionActiveMiddleware.hook({
    pkg: 'core',
    type: EXTENSION_TYPE.MODULE,
    extensionId: 'repository',
  }),
]
