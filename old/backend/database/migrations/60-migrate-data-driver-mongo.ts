/**
 * Stamps `DATA_DRIVER: 'mongo'` on the installation that already existed.
 *
 * The database of the data tables became a Setup Wizard choice
 * (`database` step: Mongo or Postgres), written to the instance Setting and
 * immutable. An installation that finished the setup before the choice existed has the
 * dynamic collections in Mongo, and that is what the field must say — without the
 * stamp the facade falls back to Mongo by omission, which amounts to the same today, but the
 * omission goes away so that "has not chosen yet" and "chose Mongo"
 * are never the same `null`.
 *
 * Idempotent: only touches the instance document with `SETUP_COMPLETED` and without
 * `DATA_DRIVER`. A new installation (setup pending) stays `null` until the wizard.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/60-migrate-data-driver-mongo.ts
 */
import { MigrationRunner } from '../runners/migration-runner'

await MigrationRunner.runMigration({
  title: 'Carimbo do banco das tabelas de dados (mongo)',
  marker: 'MIGRATION_DATA_DRIVER_AT',
  async run({ db }): Promise<string> {
    const result = await db.collection('settings').updateOne(
      {
        workspace: null,
        SETUP_COMPLETED: true,
        $or: [{ DATA_DRIVER: null }, { DATA_DRIVER: { $exists: false } }],
      },
      { $set: { DATA_DRIVER: 'mongo' } },
    )

    if (result.modifiedCount === 0) return 'nada a carimbar'
    return 'instalação carimbada como mongo'
  },
})
