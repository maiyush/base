/**
 * Fills the `status` of the rows that migration 07 did not reach.
 *
 * 07 (`row-status-trashed`) switched the trash from `trashed: boolean` to
 * `status: 'published' | 'trashed'`. The upgrade rehearsal against the production
 * database showed it left **rows without any `status`**: those that did not
 * have the `trashed` key written, because they were born before the field existed
 * or through a write path that did not fill it.
 *
 * **Today this hides no row, and that is why it went unnoticed**: the
 * listing filters by `trashedAt`, not by `status`
 * (`app/services/row-query/`). But it is a time bomb — the day a
 * query starts filtering by `status`, those rows vanish from the screen with nothing in the
 * logs, and the cause will be years back. A repair migration is cheaper
 * than that investigation.
 *
 * `trashedAt` is the source of truth: whoever has a date went to the trash, the rest
 * is published. It is the same rule the listing already applies, so the backfill
 * changes nothing anyone sees.
 *
 * Idempotent: only touches a row **without the key**.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/59-migrate-backfill-row-status.ts
 */
import { DataCollections } from './_shared.data-collections'
import { MigrationRunner } from '../runners/migration-runner'

const PUBLISHED = 'published'
const TRASHED = 'trashed'

await MigrationRunner.runMigration({
  title: 'Backfill do status das rows',
  marker: 'MIGRATION_ROW_STATUS_BACKFILL_AT',
  withDataConnection: true,
  async run({ db, dataDb, dataDbOf, logger }): Promise<string> {
    if (!dataDb) return 'sem conexão de dados'

    // Through the table registry, like 07: the dynamic database also holds the
    // relationship pivots, which have no `status` and must not get one.
    // Each table in the database of **its** workspace.
    let publishedCount = 0
    let trashedCount = 0

    await DataCollections.forEachDataCollection(
      db,
      dataDbOf,
      { projection: { slug: 1, workspace: 1 } },
      async (_table, tableDb, slug) => {
        const collection = tableDb.collection(slug)

        const pending = await collection.countDocuments({
          status: { $exists: false },
        })

        if (pending === 0) return

        const untouched = await collection.updateMany(
          { status: { $exists: false }, trashedAt: null },
          { $set: { status: PUBLISHED } },
        )

        const inTrash = await collection.updateMany(
          { status: { $exists: false }, trashedAt: { $ne: null } },
          { $set: { status: TRASHED } },
        )

        publishedCount += untouched.modifiedCount
        trashedCount += inTrash.modifiedCount

        logger.item(
          `${slug}: ${untouched.modifiedCount} publicada(s), ${inTrash.modifiedCount} na lixeira`,
        )
      },
    )

    if (publishedCount + trashedCount === 0) return 'nenhuma row sem status'

    return `${publishedCount} publicada(s) e ${trashedCount} na lixeira`
  },
})
