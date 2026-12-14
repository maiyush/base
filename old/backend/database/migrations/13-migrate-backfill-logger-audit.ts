/**
 * Migration: Backfill of the referenced record's fields in the logs (/logs).
 *
 * The action history (`logs` collection) started showing, per line, data of
 * the referenced RECORD (object_id): who created it, who last modified it, and
 * when. That data is written to the log at write time (logger.hook), but old
 * logs do not have it.
 *
 * This migration walks the ROW object logs (dynamic table ROWs have the
 * CREATOR/UPDATER fields) and copies the record's current values to the log.
 * Logs of other object types stay null. Idempotent: re-running produces the
 * same result.
 *
 * Idempotent via a marker in the Setting singleton:
 *   MIGRATION_LOGGER_AUDIT_AT
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/13-migrate-backfill-logger-audit.ts            # backfill (skips if already migrated)
 *   node --import @swc-node/register/esm-register database/migrations/13-migrate-backfill-logger-audit.ts -- --force # re-run, ignoring marker
 *   (on Docker boot it runs through scripts/migrations/13-migrate-backfill-logger-audit.sh)
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (logs + tables)
 *   DB_DATA_DATABASE - Data database name (dynamic row collections)
 */

import { ObjectId, type AnyBulkWriteOperation, type Db } from 'mongodb'

import LoggerRowAuditService from '#services/logger-row-audit/logger-row-audit.service'

import { MigrationRunner } from '../runners/migration-runner'

// The migration runs outside the DI container. The connections arrive as a
// method parameter (`resolve`) and the service has no dependency: building it
// by hand is what a migration does.
const loggerAudit = new LoggerRowAuditService()

const TITLE = 'Backfill de auditoria dos logs'

class MigrateBackfillLoggerAudit {
  static async backfillLoggerAudit(
    systemDb: Db,
    dataDb: Db,
  ): Promise<{ scanned: number; updated: number }> {
    const logsCol = systemDb.collection('logs')

    // Only ROW logs: the only reliable source of the object's creator/updater.
    const cursor = logsCol.find({ object: 'ROW' })

    let scanned = 0
    let updated = 0
    let batch: AnyBulkWriteOperation[] = []

    const flush = async (): Promise<void> => {
      if (batch.length === 0) return
      const result = await logsCol.bulkWrite(batch)
      updated += result.modifiedCount ?? 0
      batch = []
    }

    for await (const log of cursor) {
      scanned++

      const audit = await loggerAudit.resolve({
        systemDb,
        // Mongo installation migration: reads the raw collection of the data
        // database it opened itself. Only the four audit fields.
        readRow: (slug, id) =>
          dataDb.collection(slug).findOne(
            { _id: new ObjectId(id) },
            {
              projection: {
                creator: 1,
                updater: 1,
                createdAt: 1,
                updatedAt: 1,
              },
            },
          ),
        object: log.object ?? null,
        objectId: log.object_id ?? null,
        url: log.url ?? '',
      })

      // No reliable source: does not touch the log (keeps null).
      if (
        !audit.creator &&
        !audit.updater &&
        !audit.objectCreatedAt &&
        !audit.objectUpdatedAt
      ) {
        continue
      }

      batch.push({
        updateOne: {
          filter: { _id: log._id },
          update: {
            $set: {
              creator: audit.creator,
              updater: audit.updater,
              objectCreatedAt: audit.objectCreatedAt,
              objectUpdatedAt: audit.objectUpdatedAt,
            },
          },
        },
      })

      if (batch.length >= 500) await flush()
    }

    await flush()

    return { scanned, updated }
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_LOGGER_AUDIT_AT',
  withDataConnection: true,
  async run({ db, dataDb: rawDataDb }): Promise<string> {
    const systemDb = db
    if (!rawDataDb) throw new Error('withDataConnection sem database de dados')
    const dataDb = rawDataDb

    const result = await MigrateBackfillLoggerAudit.backfillLoggerAudit(
      systemDb,
      dataDb,
    )

    return `${result.scanned} logs de ROW lidos, ${result.updated} atualizados`
  },
})
