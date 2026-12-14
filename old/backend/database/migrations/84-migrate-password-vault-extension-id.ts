/**
 * Migration: the password vault module goes from `senhas` to `passwords`.
 *
 * Code, folder and route names are English (`typescript.md` §12), so the
 * module moved to `app/extensions/apps/modules/passwords/` and its route to
 * `/e/apps/passwords`. The extension catalogue keys a module by
 * `(pkg, type, extensionId)`: without this rename the boot would mark the old
 * `senhas` document unavailable and create a fresh `passwords` one, and every
 * workspace decision (`extension-workspace-states.extension` points at the
 * `_id`) and every menu pointing at the module would be left behind.
 *
 * What changes:
 *   - `extensions`: `extensionId`, `route` and the manifest snapshot `id`/`route`;
 *   - `menus`: `extension.extensionId` and a `url` under the old route.
 *
 * The secrets are untouched: the AAD `senhas:<channel>:<field>` is part of the
 * stored ciphertext and stays as it was written.
 *
 * Idempotent: the second pass finds no `senhas` document and no old url.
 *
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/84-migrate-password-vault-extension-id.ts
 */
import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

const OLD_ID = 'senhas'
const NEW_ID = 'passwords'
const OLD_ROUTE = '/e/apps/senhas'
const NEW_ROUTE = '/e/apps/passwords'
const MODULE = { pkg: 'apps', type: 'MODULE' } as const

await MigrationRunner.runMigration({
  title: 'Password vault extension id (senhas -> passwords)',
  marker: 'MIGRATION_PASSWORD_VAULT_EXTENSION_ID_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    const extensions = db.collection('extensions')
    const current = await extensions.findOne({ ...MODULE, extensionId: NEW_ID })
    const legacy = await extensions.findOne({ ...MODULE, extensionId: OLD_ID })

    let renamed = 0
    if (legacy && current) {
      // The new image booted before the migration: the fresh document has no
      // workspace decision yet, the legacy one does. Keep the legacy `_id`.
      await db
        .collection('extension-workspace-states')
        .deleteMany({ extension: current._id })
      await extensions.deleteOne({ _id: current._id })
      logger.item(`extensions: dropped the fresh "${NEW_ID}" created by boot`)
    }
    if (legacy) {
      const result = await extensions.updateOne(
        { _id: legacy._id },
        {
          $set: {
            extensionId: NEW_ID,
            route: NEW_ROUTE,
            'manifestSnapshot.id': NEW_ID,
            'manifestSnapshot.route': NEW_ROUTE,
          },
        },
      )
      renamed = result.modifiedCount
    }
    logger.item(`extensions: ${renamed}`)

    const menuIds = await db
      .collection('menus')
      .updateMany(
        { 'extension.pkg': MODULE.pkg, 'extension.extensionId': OLD_ID },
        { $set: { 'extension.extensionId': NEW_ID } },
      )
    logger.item(`menus (extension): ${menuIds.modifiedCount}`)

    const menuUrls = await db
      .collection('menus')
      .updateMany({ url: { $regex: `^${OLD_ROUTE}(/|$)` } }, [
        {
          $set: {
            url: {
              $concat: [
                NEW_ROUTE,
                {
                  $substrCP: ['$url', OLD_ROUTE.length, { $strLenCP: '$url' }],
                },
              ],
            },
          },
        },
      ])
    logger.item(`menus (url): ${menuUrls.modifiedCount}`)

    return {
      summary: `${renamed} extension(s), ${menuIds.modifiedCount + menuUrls.modifiedCount} menu(s) moved to "${NEW_ID}"`,
    }
  },
})
