/**
 * Migration: Move dynamic collections from system DB to data DB.
 *
 * Idempotent via marker fields in the Setting singleton:
 *   - MIGRATION_DUAL_CONNECTION_AT          (set after copy completes)
 *   - MIGRATION_DUAL_CONNECTION_DROPPED_AT  (set after --drop-source completes)
 *
 * Safe to run on every container boot: second run is a no-op (single findOne).
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/01-migrate-dual-connection.ts                 # copy (skips if already migrated)
 *   node --import @swc-node/register/esm-register database/migrations/01-migrate-dual-connection.ts -- --force       # copy again, ignoring marker
 *   node --import @swc-node/register/esm-register database/migrations/01-migrate-dual-connection.ts -- --drop-source # drop source collections (requires prior migration)
 *   (no boot Docker roda via scripts/migrations/01-migrate-dual-connection.sh)
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (source)
 *   DB_DATA_DATABASE - Data database name (target)
 */

import type { Db } from 'mongodb'

import { WriteRefusalError } from '#core/write-refusal'

import { MigrationRunner } from '../runners/migration-runner'
import { TaskLogger } from '../runners/task-logger'

const DROP_SOURCE = process.argv.includes('--drop-source')
const FORCE = process.argv.includes('--force')
const TITLE = 'Cópia de dados (system para data)'

type SettingMarkerDoc = {
  MIGRATION_DUAL_CONNECTION_AT?: Date | null
  MIGRATION_DUAL_CONNECTION_DROPPED_AT?: Date | null
}

class MigrateDualConnection {
  static async copyCollections(
    sourceDb: Db,
    targetDb: Db,
    logger: TaskLogger,
  ): Promise<{ migrated: number; skipped: number; total: number }> {
    const tables = await sourceDb
      .collection('tables')
      .find({ trashed: { $ne: true } })
      .project({ slug: 1 })
      .toArray()

    if (tables.length === 0) return { migrated: 0, skipped: 0, total: 0 }

    let migrated = 0
    let skipped = 0

    for (const table of tables) {
      const slug = table.slug
      if (!slug) {
        skipped++
        continue
      }

      const sourceCollections = await sourceDb
        .listCollections({ name: slug })
        .toArray()

      if (sourceCollections.length === 0) {
        logger.item(`${slug}: sem collection na origem, pulada`)
        skipped++
        continue
      }

      const sourceCol = sourceDb.collection(slug)
      const count = await sourceCol.countDocuments()

      if (count === 0) {
        logger.item(`${slug}: collection vazia, pulada`)
        skipped++
        continue
      }

      const docs = await sourceCol.find().toArray()
      const targetCol = targetDb.collection(slug)

      try {
        await targetCol.insertMany(docs, { ordered: false })
      } catch (error: unknown) {
        if (WriteRefusalError.isDuplicateKey(error)) {
          logger.item(`${slug}: duplicatas ignoradas (${count} docs)`)
        } else {
          logger.item(`erro em ${slug}: ${String(error)}`)
          continue
        }
      }

      logger.item(`${slug}: ${count} documentos copiados`)
      migrated++
    }

    return { migrated, skipped, total: tables.length }
  }

  static async dropSourceCollections(
    sourceDb: Db,
    logger: TaskLogger,
  ): Promise<{ dropped: number; skipped: number; total: number }> {
    const tables = await sourceDb
      .collection('tables')
      .find({ trashed: { $ne: true } })
      .project({ slug: 1 })
      .toArray()

    let dropped = 0
    let skipped = 0

    for (const table of tables) {
      const slug = table.slug
      if (!slug) {
        skipped++
        continue
      }

      const sourceCollections = await sourceDb
        .listCollections({ name: slug })
        .toArray()

      if (sourceCollections.length === 0) {
        logger.item(`${slug}: sem collection na origem, pulada`)
        skipped++
        continue
      }

      await sourceDb.dropCollection(slug)
      logger.item(`${slug}: removida da origem`)
      dropped++
    }

    return { dropped, skipped, total: tables.length }
  }

  static async migrate(): Promise<void> {
    const logger = new TaskLogger(TITLE)

    const {
      client,
      db: sourceDb,
      dataDb: targetDb,
    } = await MigrationRunner.openMigrationClient(logger)

    // Only the markers matter; the Setting is read raw.
    const SettingMarker = sourceDb.collection<SettingMarkerDoc>('settings')

    const setting = await SettingMarker.findOne({ workspace: null })

    try {
      if (DROP_SOURCE) {
        if (!setting?.MIGRATION_DUAL_CONNECTION_AT) {
          logger.failed(
            'cópia ainda não registrada: rode `sh scripts/migrations/01-migrate-dual-connection.sh` antes do drop',
          )
          process.exit(1)
        }

        const droppedAt = setting?.MIGRATION_DUAL_CONNECTION_DROPPED_AT
        if (droppedAt && !FORCE) {
          logger.skipped(droppedAt)
          return
        }

        logger.running()
        const result = await MigrateDualConnection.dropSourceCollections(
          sourceDb,
          logger,
        )
        logger.done(
          `${result.dropped} removidas, ${result.skipped} puladas (${result.total} no total)`,
        )

        await SettingMarker.updateOne(
          { workspace: null },
          { $set: { MIGRATION_DUAL_CONNECTION_DROPPED_AT: new Date() } },
          { upsert: true },
        )
        return
      }

      const appliedAt = setting?.MIGRATION_DUAL_CONNECTION_AT
      if (appliedAt && !FORCE) {
        logger.skipped(appliedAt)
        return
      }

      logger.running()
      const result = await MigrateDualConnection.copyCollections(
        sourceDb,
        targetDb,
        logger,
      )
      logger.done(
        `${result.migrated} copiadas, ${result.skipped} puladas (${result.total} no total)`,
      )

      await SettingMarker.updateOne(
        { workspace: null },
        { $set: { MIGRATION_DUAL_CONNECTION_AT: new Date() } },
        { upsert: true },
      )
    } finally {
      await client.close()
    }
  }
}

try {
  await MigrateDualConnection.migrate()
} catch (error) {
  MigrationRunner.reportMigrationFailure(TITLE, error)
}
