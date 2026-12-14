import { AREA_CAPABILITY, EXTENSION_TYPE } from '@lowcodejs/shared'

import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'

/**
 * The guard stack of the tool's two routes (`export-table`, `import-table`):
 * authenticated, with `USE_TABLE_IMPORT_EXPORT`, and with the extension active.
 *
 * The capability belongs to the tool. Exporting reads **all** the rows of the
 * table through `findAllRaw`, without a row guard and without projecting hidden fields;
 * importing creates a table from the sent JSON, and the `structure` carries
 * `methods` (`onLoad`/`beforeSave`/`afterSave`), which are scripts executed by the
 * runner. With `MANAGE_TOOLS` both came for free along with the other
 * tools.
 */
export const tablesImportExportGuards = [
  AuthenticationMiddleware.hook({
    optional: false,
  }),
  PermissionMiddleware.hook(AREA_CAPABILITY.USE_TABLE_IMPORT_EXPORT),
  ExtensionActiveMiddleware.hook({
    pkg: 'core',
    type: EXTENSION_TYPE.TOOL,
    extensionId: 'tables-import-export',
  }),
]
