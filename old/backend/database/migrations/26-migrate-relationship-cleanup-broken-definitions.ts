/**
 * Migration: cleans RelationshipDefinitions with a missing source or target table.
 *
 * When a table was deleted without RelationshipDeletionService's cleanupTable()
 * quarantining the mirrors (bug fixed in this branch), definitions were left with
 * source.table._id or target.table._id pointing to tables that do not exist. Those
 * surviving mirror fields show up in the UI as "Relacionamento não configurado".
 *
 * This migration:
 *   1. Loads every non-trashed relationship-definition.
 *   2. For each definition with a missing source or target:
 *      a. Finds every field with relationship.relationshipId == definition._id.
 *      b. Quarantines each surviving field (trashed=true + removal from fieldOrder* and fields[]).
 *      c. Removes the _schema path from the parent table.
 *      d. Deletes every link of the definition.
 *      e. Deletes the definition.
 *   3. Writes the MIGRATION_RELATIONSHIP_BROKEN_DEFINITIONS_AT marker when all is ok.
 *
 * Idempotent: re-running is safe (already deleted definitions are not found).
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/26-migrate-relationship-cleanup-broken-definitions.ts
 *   (on Docker boot it runs through scripts/migrations/26-migrate-relationship-cleanup-broken-definitions.sh)
 *
 * Environment variables required:
 *   DATABASE_URL  - MongoDB connection string
 *   DB_DATABASE   - System database name (fields, tables, relationship-*)
 */

import type { ObjectId, Db } from 'mongodb'

import { FieldOrder } from './_shared.field-order'
import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

const TITLE = 'Limpeza de definitions de relacionamento quebradas'

type DefinitionDoc = {
  _id: ObjectId
  trashed?: boolean
  source?: { table?: { _id?: ObjectId | null } }
  target?: { table?: { _id?: ObjectId | null } }
}

type FieldDoc = {
  _id: ObjectId
  slug: string
  group?: unknown
}

type TableDoc = {
  _id: ObjectId
  slug: string
  _schema?: Record<string, unknown>
}

class MigrateRelationshipCleanupBrokenDefinitions {
  static async cleanupBrokenDefinitions(
    db: Db,
    logger: TaskLogger,
  ): Promise<{ definitions: number; fields: number }> {
    const defsCol = db.collection<DefinitionDoc>('relationship-definitions')
    const linksCol = db.collection('relationship-links')
    const fieldsCol = db.collection<FieldDoc>('fields')
    const tablesCol = db.collection<TableDoc>('tables')

    const definitions = await defsCol.find({ trashed: { $ne: true } }).toArray()

    let cleanedDefinitions = 0
    let cleanedFields = 0
    const now = new Date()

    for (const definition of definitions) {
      const sourceTableId = definition.source?.table?._id
      const targetTableId = definition.target?.table?._id

      let broken = false

      if (sourceTableId) {
        const sourceExists = await tablesCol.findOne({
          _id: sourceTableId,
          trashed: { $ne: true },
        })
        if (!sourceExists) broken = true
      } else {
        broken = true
      }

      if (!broken && targetTableId) {
        const targetExists = await tablesCol.findOne({
          _id: targetTableId,
          trashed: { $ne: true },
        })
        if (!targetExists) broken = true
      } else if (!broken) {
        broken = true
      }

      if (!broken) continue

      const survivingFields = await fieldsCol
        .find({
          'relationship.relationshipId': definition._id,
          trashed: { $ne: true },
        })
        .toArray()

      for (const field of survivingFields) {
        await fieldsCol.updateOne(
          { _id: field._id },
          { $set: { trashed: true, trashedAt: now } },
        )

        // Captures the parent table BEFORE the $pull so it can $unset the _schema.
        const parentTable = await tablesCol.findOne(
          { fields: field._id },
          { projection: { _id: 1 } },
        )
        let tableWithGroup: TableDoc | null = null
        if (!parentTable) {
          tableWithGroup = await tablesCol.findOne(
            { 'groups.fields': field._id },
            { projection: { _id: 1 } },
          )
        }

        await tablesCol.updateMany(
          { fields: field._id },
          {
            $pull: FieldOrder.fieldRefs(field._id),
          },
        )

        if (parentTable) {
          await tablesCol.updateOne(
            { _id: parentTable._id },
            { $unset: { [`_schema.${field.slug}`]: '' } },
          )
        } else if (tableWithGroup) {
          // $pull with the positional filter `$[g]`: a dynamic key that the driver's
          // PullOperator type does not express. Typing the update as a Record
          // avoids an assertion on the literal.
          const pullGroupField: Record<string, unknown> = {
            $pull: { 'groups.$[g].fields': field._id },
          }
          await tablesCol.updateOne(
            { _id: tableWithGroup._id },
            pullGroupField,
            {
              arrayFilters: [{ 'g.fields': field._id }],
            },
          )
          await tablesCol.updateOne(
            { _id: tableWithGroup._id },
            { $unset: { [`_schema.${field.slug}`]: '' } },
          )
        }

        logger.item(
          `campo ${field.slug} quarentenado (definition quebrada ${definition._id})`,
        )
        cleanedFields++
      }

      await linksCol.deleteMany({ relationshipId: definition._id })
      await defsCol.deleteOne({ _id: definition._id })

      logger.item(`definition ${definition._id} deletada (tabela ausente)`)
      cleanedDefinitions++
    }

    return { definitions: cleanedDefinitions, fields: cleanedFields }
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RELATIONSHIP_BROKEN_DEFINITIONS_AT',
  async run({ db, logger }): Promise<string> {
    const result =
      await MigrateRelationshipCleanupBrokenDefinitions.cleanupBrokenDefinitions(
        db,
        logger,
      )

    return `${result.definitions} definitions quebradas removidas, ${result.fields} campos quarentenados`
  },
})
