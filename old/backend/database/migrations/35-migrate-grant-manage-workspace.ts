/**
 * Migration: ensures the `MANAGE_WORKSPACE` capability in the installation's
 * Master group.
 *
 * The capability was born with the workspaces slice, and the Master group of an
 * installation that already existed only gets it through the `$addToSet` of
 * `WorkspaceService.ensureSystemGroups`, called by the group seeder.
 * On an installation where that seeder did not run after the deploy, or where
 * someone edited the group permissions by hand, the Master lacks it, the
 * "Workspaces" item disappears from the menu and the workspaces screen becomes unreachable.
 *
 * The migration is deliberately redundant with the seeder: it runs **before** it
 * on boot and the summary in the log says at once whether the permission was really
 * missing, separating that diagnosis from the privilege bypass in the frontend.
 *
 * Idempotent via a marker in the instance Setting:
 *   - MIGRATION_GRANT_MANAGE_WORKSPACE_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/35-migrate-grant-manage-workspace.ts
 *   Prod: node database/migrations/35-migrate-grant-manage-workspace.js
 */

import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Capacidade de ambientes no grupo Master'

const CAPABILITY_SLUG = 'MANAGE_WORKSPACE'
const MASTER_SLUG = 'MASTER'

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_GRANT_MANAGE_WORKSPACE_AT',
  async run({ db, logger }): Promise<string> {
    const permission = await db
      .collection('permissions')
      .findOne({ slug: CAPABILITY_SLUG })

    // The permission seeder runs after the migrations: on the first boot of an
    // old installation the permission does not exist yet. The marker is not held
    // on purpose: the group seeder itself grants the capability right
    // after, and the migration has nothing to reprocess.
    if (!permission) {
      return 'permissão MANAGE_WORKSPACE ainda não semeada: o seeder concede'
    }

    // Only the Master group **of the installation**: `workspace: null` covers both
    // the stamped document and the legacy one, born before the field existed.
    // A workspace Master has its own workspace's permissions and must not
    // gain installation authority through a table.
    const result = await db
      .collection('user-groups')
      .updateMany(
        { slug: MASTER_SLUG, workspace: null },
        { $addToSet: { permissions: permission._id } },
      )

    logger.item(`${result.matchedCount} grupo(s) Master na instalação`)

    return `${result.modifiedCount} de ${result.matchedCount} grupo(s) Master atualizados`
  },
})
