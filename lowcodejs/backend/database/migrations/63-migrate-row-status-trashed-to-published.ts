/**
 * Removes the `status: 'trashed'` that migrations 07 and 59 wrote.
 *
 * 07 switched the trash from `trashed: boolean` to a `status` with two
 * values, `published` and `trashed`, and 59 filled the rows 07 did not
 * reach with the same rule. After that the trash went back to being only
 * `trashedAt`, and `status` came to mean something else: draft or
 * published (`ROW_STATUS`, `draft` | `published`). `trashed` was left outside
 * the domain, and **restoring** the row does not erase it -- `remove-from-trash` only
 * clears `trashedAt`. The restored row kept a status no screen
 * knows: neither draft nor published.
 *
 * `trashedAt` is the source of truth of the trash, so `trashed` becomes
 * `published` in both situations: the row in the trash stays in the trash (through
 * `trashedAt`), and the restored one becomes published again, which is what it was
 * before going to the trash -- a draft never went through 07 nor 59.
 *
 * Does not edit 07 nor 59: an applied migration does not change, it is fixed with another one.
 * Mongo only: a Postgres installation is born after both (migration 60).
 *
 * Idempotent: only touches a row with `status: 'trashed'`.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/63-migrate-row-status-trashed-to-published.ts
 */
import { DataCollections } from './_shared.data-collections'
import { MigrationRunner } from '../runners/migration-runner'

const LEGACY_TRASHED = 'trashed'
const PUBLISHED = 'published'

await MigrationRunner.runMigration({
  title: 'Status trashed das rows vira published',
  marker: 'MIGRATION_ROW_STATUS_TRASHED_FIXED_AT',
  withDataConnection: true,
  async run({ db, dataDb, dataDbOf, logger }): Promise<string> {
    if (!dataDb) return 'sem conexão de dados'

    // Through the table registry, like 59: the dynamic database also holds the
    // relationship pivots, which have no `status`.
    let total = 0

    await DataCollections.forEachDataCollection(
      db,
      dataDbOf,
      { projection: { slug: 1, workspace: 1 } },
      async (_table, tableDb, slug) => {
        const result = await tableDb
          .collection(slug)
          .updateMany(
            { status: LEGACY_TRASHED },
            { $set: { status: PUBLISHED } },
          )
        if (result.modifiedCount === 0) return

        total += result.modifiedCount
        logger.item(`${slug}: ${result.modifiedCount} row(s)`)
      },
    )

    if (total === 0) return 'nenhuma row com status trashed'
    return `${total} row(s) de trashed para published`
  },
})
