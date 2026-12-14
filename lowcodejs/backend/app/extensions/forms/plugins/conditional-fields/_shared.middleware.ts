import { EXTENSION_TYPE } from '@lowcodejs/shared'

import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'

/** The plugin's routes answer 404 while it is off in the workspace. */
export const conditionalFieldsGuard = ExtensionActiveMiddleware.hook({
  pkg: 'forms',
  type: EXTENSION_TYPE.PLUGIN,
  extensionId: 'conditional-fields',
})
