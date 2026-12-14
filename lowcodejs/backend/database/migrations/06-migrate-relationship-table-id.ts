/**
 * Migration: backfill relationship.table._id in Field documents.
 *
 * Idempotent via marker field in the Setting singleton:
 *   - MIGRATION_RELATIONSHIP_TABLE_ID_AT (set after backfill completes)
 *
 * Safe to run on every container boot: second run is a no-op (single findOne).
 *
 * Finds all Field documents with type=RELATIONSHIP where relationship.table._id
 * is null or missing, looks up the Table by relationship.table.slug, and
 * backfills the _id. This makes relationship references slug-independent.
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/06-migrate-relationship-table-id.ts            # backfill (skips if already done)
 *   node --import @swc-node/register/esm-register database/migrations/06-migrate-relationship-table-id.ts -- --force # re-run ignoring marker
 *   (no boot Docker roda via scripts/migrations/06-migrate-relationship-table-id.sh)
 *
 * Environment variables required:
 *   DATABASE_URL - MongoDB connection string
 *   DB_DATABASE  - System database name
 */

import type { Collection, ObjectId } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

type FieldMigrationDoc = {
  _id: ObjectId
  relationship?: {
    table?: {
      _id?: ObjectId | null
      slug?: string
    }
  }
}

type TableMigrationDoc = {
  _id: ObjectId
  slug: string
}

class MigrateRelationshipTableId {
  static async backfillRelationshipTableId(
    FieldModel: Collection<FieldMigrationDoc>,
    TableModel: Collection<TableMigrationDoc>,
    logger: TaskLogger,
  ): Promise<{ updated: number; skipped: number }> {
    const fields = await FieldModel.find({
      type: 'RELATIONSHIP',
      $or: [
        { 'relationship.table._id': { $exists: false } },
        { 'relationship.table._id': null },
      ],
    }).toArray()

    if (fields.length === 0) return { updated: 0, skipped: 0 }

    let updated = 0
    let skipped = 0

    for (const field of fields) {
      const slug = field.relationship?.table?.slug

      if (!slug) {
        logger.item(`campo ${field._id.toString()}: sem slug de tabela, pulado`)
        skipped++
        continue
      }

      const table = await TableModel.findOne({ slug })

      if (!table) {
        logger.item(`${slug}: tabela não encontrada, pulado`)
        skipped++
        continue
      }

      await FieldModel.updateOne(
        { _id: field._id },
        { $set: { 'relationship.table._id': table._id } },
      )
      updated++
      logger.item(`${slug}: vínculo atualizado`)
    }

    return { updated, skipped }
  }
}

await MigrationRunner.runMigration({
  title: 'ID de tabela em relacionamentos',
  marker: 'MIGRATION_RELATIONSHIP_TABLE_ID_AT',
  async run({ db, logger }): Promise<string> {
    const result = await MigrateRelationshipTableId.backfillRelationshipTableId(
      db.collection<FieldMigrationDoc>('fields'),
      db.collection<TableMigrationDoc>('tables'),
      logger,
    )
    return `${result.updated} atualizados, ${result.skipped} pulados`
  },
})
