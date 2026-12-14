/**
 * Fills the `creator` of the rows born through the form before ec80cfc.
 *
 * The form creates the record as a draft through `PATCH /rows/auto-save` and
 * publishes it through `PUT`, which does not touch `creator` on purpose. The auto-save did not
 * write `creator`: the Creator column stayed empty forever ("coluna
 * criador nao e preenchida ao criar um registro"). ec80cfc fixed it for the
 * new rows; the old ones keep a null `creator`.
 *
 * The best available approximation is the `updater`: the `PUT` that published the row
 * wrote it with whoever saved. A row edited later by someone else keeps the name
 * of whoever edited last -- still better than empty, and the only source.
 *
 * Mongo only, like 63: the installations that predate the fix are Mongo
 * (migration 60); a test Postgres installation is recreated through the wizard.
 *
 * Idempotent: only touches a row without `creator` and with `updater`.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/70-migrate-backfill-row-creator.ts
 */
import { DataCollections } from './_shared.data-collections'
import { MigrationRunner } from '../runners/migration-runner'

await MigrationRunner.runMigration({
  title: 'Criador das rows antigas preenchido com o updater',
  marker: 'MIGRATION_ROW_CREATOR_BACKFILL_AT',
  withDataConnection: true,
  async run({ db, dataDbOf, logger }): Promise<string> {
    // Through the table registry, like 59 and 63: the dynamic database also
    // holds the relationship pivots, which have no `creator`.
    let total = 0

    await DataCollections.forEachDataCollection(
      db,
      dataDbOf,
      { projection: { slug: 1, workspace: 1 } },
      async (_table, tableDb, slug) => {
        // `creator: null` matches the missing field and the written null.
        const result = await tableDb
          .collection(slug)
          .updateMany({ creator: null, updater: { $ne: null } }, [
            { $set: { creator: '$updater' } },
          ])
        if (result.modifiedCount === 0) return

        total += result.modifiedCount
        logger.item(`${slug}: ${result.modifiedCount} row(s)`)
      },
    )

    if (total === 0) return 'nenhuma row sem criador'
    return `${total} row(s) com o criador preenchido`
  },
})
