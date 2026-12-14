/**
 * Migration: converts embedded relationships (array of ObjectIds in
 * `row[field.slug]`) to the pivot model (RelationshipDefinition +
 * RelationshipLink).
 *
 * For each top-level RELATIONSHIP field not yet migrated
 * (`relationship.relationshipId` missing):
 *  1. Resolves the source table (the one holding the field) and the target (relationship.table).
 *  2. Detects N:N: if some target record is referenced by >1 source, the
 *     target side becomes `multiple` (otherwise 1:N, single target).
 *  3. Creates the mirror field in the target (`visible:false`, multiple as above).
 *  4. Creates the RelationshipDefinition (onDelete=CASCADE) and sets
 *     `relationshipId`/`visible` on the source field and on the mirror.
 *  5. Creates one RelationshipLink per embedded ObjectId (idempotent via a
 *     unique index). Validates the count per row before `$unset` of the embedded array.
 *  6. Rebuilds the `_schema` of both tables and injects the mirror into
 *     `target.fields` + `fieldOrder*`.
 *
 * Idempotent: fields that already have `relationshipId` are skipped; the unique
 * index prevents duplicate links; `$unset` is a no-op on already clean rows. The
 * marker is only written if no field fails (pending fields are reprocessed on the next boot).
 *
 * Idempotent via a marker in the Setting singleton:
 *   MIGRATION_RELATIONSHIP_EMBEDDED_TO_LINKS_AT
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/15-migrate-relationship-embedded-to-links.ts
 *   node --import @swc-node/register/esm-register database/migrations/15-migrate-relationship-embedded-to-links.ts -- --force
 *   (on Docker boot it runs through scripts/migrations/15-migrate-relationship-embedded-to-links.sh)
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (fields, tables, relationship-*)
 *   DB_DATA_DATABASE - Data database name (dynamic row collections)
 */

import type { Db } from 'mongodb'

import {
  type FieldDoc,
  type TableDoc,
  RelationshipMigration,
} from './_shared.relationship-migration'
import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

const TITLE = 'Relacionamentos embedded para links'

class MigrateRelationshipEmbeddedToLinks {
  static async migrateField(
    systemDb: Db,
    dataDb: Db,
    field: FieldDoc,
    logger: TaskLogger,
  ): Promise<'migrated' | 'skipped' | 'failed'> {
    const tablesCol = systemDb.collection<TableDoc>('tables')
    const sourceTable = await tablesCol.findOne({ fields: field._id })
    if (!sourceTable) {
      logger.item(`${field.slug}: tabela source não encontrada, pulado`)
      return 'skipped'
    }

    const targetRef = field.relationship?.table
    let targetTable: TableDoc | null = null
    if (targetRef?._id) {
      targetTable = await tablesCol.findOne({ _id: targetRef._id })
    }
    if (!targetTable && targetRef?.slug) {
      targetTable = await tablesCol.findOne({ slug: targetRef.slug })
    }
    if (!targetTable) {
      logger.item(`${field.slug}: tabela target não encontrada, pulado`)
      return 'skipped'
    }

    const result = await RelationshipMigration.materializeRelationshipField({
      systemDb,
      dataDb,
      field,
      sourceTable,
      targetTable,
      now: new Date(),
      dropInvalidIds: false,
    })
    if (result.existing) return 'skipped'

    if (result.failedRows > 0) {
      logger.item(
        `${field.slug}: ${result.linksEnsured} links, ${result.failedRows} rows com divergência (embedded preservado)`,
      )
      return 'failed'
    }

    let cardinality = '1:N'
    if (result.targetMultiple) cardinality = 'N:N'
    logger.item(
      `${field.slug}: ${result.linksEnsured} links criados, cardinalidade ${cardinality}`,
    )
    return 'migrated'
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RELATIONSHIP_EMBEDDED_TO_LINKS_AT',
  withDataConnection: true,
  async run({ db, dataDb: rawDataDb, logger }): Promise<MigrationOutcome> {
    const systemDb = db
    if (!rawDataDb) throw new Error('withDataConnection sem database de dados')
    const dataDb = rawDataDb

    const fieldsCol = systemDb.collection<FieldDoc>('fields')
    // Top-level (group null/missing) and not yet migrated (no relationshipId).
    const relFields = await fieldsCol
      .find({
        type: 'RELATIONSHIP',
        $and: [
          { $or: [{ group: null }, { group: { $exists: false } }] },
          {
            $or: [
              { 'relationship.relationshipId': null },
              { 'relationship.relationshipId': { $exists: false } },
            ],
          },
        ],
      })
      .toArray()

    let migrated = 0
    let skipped = 0
    let failed = 0
    for (const field of relFields) {
      const result = await MigrateRelationshipEmbeddedToLinks.migrateField(
        systemDb,
        dataDb,
        field,
        logger,
      )
      if (result === 'migrated') migrated++
      if (result === 'skipped') skipped++
      if (result === 'failed') failed++
    }

    return {
      summary: `${migrated} migrados, ${skipped} pulados, ${failed} com divergência`,
      // Marker only when no field diverged; pending ones are reprocessed on boot.
      keepPending: failed > 0,
    }
  },
})
