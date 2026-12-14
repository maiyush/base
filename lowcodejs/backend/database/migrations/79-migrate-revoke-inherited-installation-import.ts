/**
 * Migration: removes `USE_INSTALLATION_IMPORT` from whoever only inherited it from
 * `MANAGE_TOOLS` through 53.
 *
 * 53 gave the four per-tool capabilities to every group with
 * `MANAGE_TOOLS`, without telling planes apart: the whole-installation import
 * (connection to an arbitrary Mongo, writes with the native driver) reached workspace
 * groups and custom groups (F8-15). It stays only with MASTER and
 * ADMINISTRATOR (decision #52); whoever else needs it gets it again through the groups
 * screen.
 *
 * The cut is the inheritance one: a group that is neither MASTER nor ADMINISTRATOR, with
 * `MANAGE_TOOLS` and with the capability. 53's other three capabilities stay.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_REVOKE_INHERITED_INSTALLATION_IMPORT_AT
 *
 *   Docker: runs on its own on boot (`scripts/migrate.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/79-migrate-revoke-inherited-installation-import.ts
 */
import type { ObjectId } from 'mongodb'

import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'

const KEPT_GROUPS = ['MASTER', 'ADMINISTRATOR'] as const

/** What this migration reads and writes on the group, through the raw driver. */
type GroupDocument = {
  slug: string
  permissions: ObjectId[]
  updatedAt: Date
}

await MigrationRunner.runMigration({
  title: 'USE_INSTALLATION_IMPORT so para MASTER e ADMINISTRATOR',
  marker: 'MIGRATION_REVOKE_INHERITED_INSTALLATION_IMPORT_AT',
  async run({ db, logger }): Promise<MigrationOutcome> {
    const permissions = db.collection('permissions')
    const groups = db.collection<GroupDocument>('user-groups')

    const source = await permissions.findOne({ slug: 'MANAGE_TOOLS' })
    const revoked = await permissions.findOne({
      slug: 'USE_INSTALLATION_IMPORT',
    })
    // Without both permissions 53 granted nothing: nothing to remove.
    if (!source || !revoked) return 'nenhuma concessão herdada da 53'

    const result = await groups.updateMany(
      {
        slug: { $nin: [...KEPT_GROUPS] },
        permissions: { $all: [source._id, revoked._id] },
      },
      { $pull: { permissions: revoked._id }, $set: { updatedAt: new Date() } },
    )

    logger.item(`${result.modifiedCount} grupo(s) sem USE_INSTALLATION_IMPORT`)
    return `${result.modifiedCount} grupo(s) perderam a importação da instalação`
  },
})
