/**
 * System group names in Portuguese.
 *
 * The four groups were born as "Master", "Administrator", "Manager" and
 * "Registered", and the name showed up raw in the table and user detail, in the
 * workspace members sheet and in the users CSV. `ensureSystemGroups`
 * already rewrites the name from `GROUP_METADATA`, but only when it runs (seed,
 * sign-up); this migration takes the change to every workspace at once.
 *
 * Idempotent: only touches a system group with the old name.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/71-migrate-system-group-names-pt.ts
 */
import { MigrationRunner } from '../runners/migration-runner'

const RENAMES = [
  { slug: 'ADMINISTRATOR', from: 'Administrator', to: 'Administrador' },
  { slug: 'MANAGER', from: 'Manager', to: 'Gerente' },
  { slug: 'REGISTERED', from: 'Registered', to: 'Registrado' },
] as const

await MigrationRunner.runMigration({
  title: 'Nome dos grupos de sistema em portugues',
  marker: 'MIGRATION_SYSTEM_GROUP_NAMES_PT_AT',
  async run({ db, logger }): Promise<string> {
    let total = 0

    for (const rename of RENAMES) {
      const result = await db
        .collection('user-groups')
        .updateMany(
          { slug: rename.slug, name: rename.from },
          { $set: { name: rename.to } },
        )
      if (result.modifiedCount === 0) continue

      total += result.modifiedCount
      logger.item(`${rename.from} -> ${rename.to}: ${result.modifiedCount}`)
    }

    if (total === 0) return 'nenhum grupo com nome antigo'
    return `${total} grupo(s) renomeado(s)`
  },
})
