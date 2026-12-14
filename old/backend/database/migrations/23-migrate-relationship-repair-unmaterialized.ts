/**
 * Migration: repairs FK-inline relationships whose data did not reach the links.
 *
 * Two symptoms handled (both leave the table "not bringing data" and, through a
 * cyclic mirror, brought populate down with OOM, fixed in parallel in
 * `row-ref-tree.service.ts`):
 *
 *  1. Definition materialized with 0 links, but the embedded array survived in
 *     `row[source.field.slug]` (ObjectIds). 15 created the definition/mirror but
 *     did not convert the embedded data. Rebuilds the links from the embedded
 *     array and `$unset`s it (links become the single source).
 *
 *  2. RELATIONSHIP field not materialized (`relationshipId` missing) OR still
 *     in a group (any shape; closes the gap of migrations 14/15, which filter
 *     `group.slug`). Lifts it to top-level + materializes it (definition + mirror
 *     + links). An orphan (missing target) becomes `trash` + removal from
 *     `table.fields`/`fieldOrder*` (takes it off the populate path).
 *
 * Idempotent: links via a unique index (upsert); definitions already materialized
 * with the embedded array already `$unset` become a no-op. The marker is only
 * written if no field/row diverges; pending ones are reprocessed on the next boot.
 *
 * Idempotent via a marker in the Setting singleton:
 *   MIGRATION_RELATIONSHIP_REPAIR_AT
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/23-migrate-relationship-repair-unmaterialized.ts
 *   (on Docker boot it runs through scripts/migrations/23-migrate-relationship-repair-unmaterialized.sh)
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (fields, tables, relationship-*)
 *   DB_DATA_DATABASE - Data database name (dynamic row collections)
 */

import type { QueryValue } from '@lowcodejs/shared'
import { ObjectId, type Db } from 'mongodb'

import { FieldOrder } from './_shared.field-order'
import {
  type FieldDoc,
  type TableDoc,
  RelationshipMigration,
} from './_shared.relationship-migration'
import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

const TITLE = 'Reparo de relacionamentos (links + não-materializados)'

type DefinitionDoc = {
  _id: ObjectId
  source?: {
    table?: { slug?: string }
    field?: { _id?: ObjectId; slug?: string }
  }
  target?: { field?: { _id?: ObjectId } }
}

class MigrateRelationshipRepairUnmaterialized {
  // Lifts a RELATIONSHIP field from inside a group to the top level. Tolerant
  // of a `group` without `slug`: the $pull uses arrayFilters by the field id. Lifts the
  // embedded data only when there is a group slug.
  static async liftFromGroup(
    systemDb: Db,
    dataDb: Db,
    field: FieldDoc,
    logger: TaskLogger,
  ): Promise<void> {
    const tablesCol = systemDb.collection<TableDoc>('tables')
    const fieldsCol = systemDb.collection<FieldDoc>('fields')

    const table = await tablesCol.findOne({ 'groups.fields': field._id })
    if (!table) {
      await fieldsCol.updateOne({ _id: field._id }, { $set: { group: null } })
      return
    }

    await tablesCol.updateOne(
      { _id: table._id },
      { $pull: { 'groups.$[g].fields': field._id } },
      { arrayFilters: [{ 'g.fields': field._id }] },
    )
    await tablesCol.updateOne(
      { _id: table._id },
      {
        $addToSet: FieldOrder.fieldRefs(field._id),
      },
    )
    await fieldsCol.updateOne({ _id: field._id }, { $set: { group: null } })

    const groupSlug = field.group?.slug
    if (!groupSlug) {
      logger.item(`${field.slug}: liftado (grupo sem slug, sem dado embedded)`)
      return
    }

    const dataCol = dataDb.collection(table.slug)
    const rows = await dataCol
      .find({ [groupSlug]: { $type: 'array' } })
      .toArray()

    let touchedRows = 0
    for (const row of rows) {
      const items = row[groupSlug]
      if (!Array.isArray(items) || items.length === 0) continue

      const union: string[] = []
      const seen = new Set<string>()
      const cleanedItems = items.map((item): QueryValue => {
        if (item === null || typeof item !== 'object') return item
        const record = { ...item }
        for (const id of RelationshipMigration.toIdArray(
          record[field.slug],
        ).filter((value) => ObjectId.isValid(value))) {
          if (!seen.has(id)) {
            seen.add(id)
            union.push(id)
          }
        }
        delete record[field.slug]
        return record
      })

      const objectIds = union.map((id) => new ObjectId(id))
      await dataCol.updateOne(
        { _id: row._id },
        { $set: { [groupSlug]: cleanedItems, [field.slug]: objectIds } },
      )
      touchedRows++
    }

    logger.item(`${field.slug}: liftado (${touchedRows} rows ajustadas)`)
  }

  // Takes the field off the populate path when it cannot be materialized (missing
  // target): trash + removal from table.fields/fieldOrder*.
  static async quarantineOrphan(
    systemDb: Db,
    field: FieldDoc,
    now: Date,
    logger: TaskLogger,
  ): Promise<void> {
    const fieldsCol = systemDb.collection<FieldDoc>('fields')
    const tablesCol = systemDb.collection<TableDoc>('tables')

    await fieldsCol.updateOne(
      { _id: field._id },
      { $set: { trashed: true, trashedAt: now } },
    )
    await tablesCol.updateMany(
      { fields: field._id },
      {
        $pull: FieldOrder.fieldRefs(field._id),
      },
    )
    logger.item(`${field.slug} órfão (target inexistente): trashed + removido`)
  }

  // Materializes a top-level field (definition + mirror + links), through the same
  // helper as #15.
  static async materializeField(
    systemDb: Db,
    dataDb: Db,
    field: FieldDoc,
    now: Date,
    logger: TaskLogger,
  ): Promise<'materialized' | 'orphan' | 'deleted' | 'failed'> {
    const tablesCol = systemDb.collection<TableDoc>('tables')
    const fieldsCol = systemDb.collection<FieldDoc>('fields')

    const sourceTable = await tablesCol.findOne({
      $or: [{ fields: field._id }, { 'groups.fields': field._id }],
    })
    if (!sourceTable) {
      await fieldsCol.deleteOne({ _id: field._id })
      logger.item(`${field.slug} campo órfão (sem tabela): deletado`)
      return 'deleted'
    }

    const targetRef = field.relationship?.table
    let targetTable: TableDoc | null = null
    if (targetRef?._id) {
      targetTable = await tablesCol.findOne({ _id: targetRef._id })
    }
    if (!targetTable && targetRef?.slug) {
      targetTable = await tablesCol.findOne({ slug: targetRef.slug })
    }
    if (!targetTable) return 'orphan'

    const result = await RelationshipMigration.materializeRelationshipField({
      systemDb,
      dataDb,
      field,
      sourceTable,
      targetTable,
      now,
      dropInvalidIds: true,
    })
    if (result.existing) return 'materialized'

    if (result.failedRows > 0) {
      logger.item(
        `${field.slug}: ${result.linksEnsured} links, ${result.failedRows} rows com divergência (embedded preservado)`,
      )
      return 'failed'
    }

    let cardinality = '1:N'
    if (result.targetMultiple) cardinality = 'N:N'
    logger.item(
      `${field.slug}: materializado (${result.linksEnsured} links, ${cardinality})`,
    )
    return 'materialized'
  }

  // Step 1: rebuilds the links of already materialized definitions from the
  // surviving embedded data in `row[source.field.slug]` (the `tarefas` case).
  // Only processes N:N (both sides multiple): 1:1/1:N definitions were already
  // converted to inline FK by migration 17; recreating links would undo that
  // work and erase the rows' FKs.
  static async backfillExistingDefinitions(
    systemDb: Db,
    dataDb: Db,
    now: Date,
    logger: TaskLogger,
  ): Promise<{ rebuilt: number; failed: number }> {
    const defsCol = systemDb.collection<DefinitionDoc>(
      'relationship-definitions',
    )
    const fieldsCol = systemDb.collection<FieldDoc>('fields')
    const linksCol = systemDb.collection('relationship-links')

    const definitions = await defsCol.find({ trashed: { $ne: true } }).toArray()

    let rebuilt = 0
    let failed = 0
    for (const definition of definitions) {
      const sourceSlug = definition.source?.table?.slug
      const fieldSlug = definition.source?.field?.slug
      if (!sourceSlug || !fieldSlug) continue

      // N:N only; OWNS_FK/REVERSE were already converted to inline FK by migration 17
      const sourceFieldId = definition.source?.field?._id
      const targetFieldId = definition.target?.field?._id
      if (!sourceFieldId || !targetFieldId) continue
      const sourceField = await fieldsCol.findOne(
        { _id: sourceFieldId },
        { projection: { multiple: 1 } },
      )
      const targetField = await fieldsCol.findOne(
        { _id: targetFieldId },
        { projection: { multiple: 1 } },
      )
      const isNtoN =
        sourceField?.multiple === true && targetField?.multiple === true
      if (!isNtoN) continue

      const { linksEnsured, failedRows } =
        await RelationshipMigration.backfillLinksFromEmbedded(
          dataDb,
          linksCol,
          {
            sourceSlug,
            fieldSlug,
            definitionId: definition._id,
            now,
            dropInvalidIds: true,
          },
        )

      let suffix = ''
      if (failedRows > 0) suffix = `, ${failedRows} divergências`
      if (linksEnsured > 0 || failedRows > 0) {
        logger.item(
          `${sourceSlug}.${fieldSlug}: ${linksEnsured} links reconstruídos${suffix}`,
        )
      }
      if (linksEnsured > 0 && failedRows === 0) rebuilt++
      if (failedRows > 0) failed++
    }

    return { rebuilt, failed }
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RELATIONSHIP_REPAIR_AT',
  withDataConnection: true,
  async run({ db, dataDb: rawDataDb, logger }): Promise<MigrationOutcome> {
    const systemDb = db
    if (!rawDataDb) throw new Error('withDataConnection sem database de dados')
    const dataDb = rawDataDb

    const now = new Date()

    // Step 1: link backfill on already materialized definitions (embedded data
    // survived but the links stayed empty), the tarefas/release case.
    const back =
      await MigrateRelationshipRepairUnmaterialized.backfillExistingDefinitions(
        systemDb,
        dataDb,
        now,
        logger,
      )

    // Step 2: fields not materialized or still in a group (closes the 14/15 gap).
    const fieldsCol = systemDb.collection<FieldDoc>('fields')
    const stuck = await fieldsCol
      .find({
        type: 'RELATIONSHIP',
        trashed: { $ne: true },
        $or: [
          { 'relationship.relationshipId': null },
          { 'relationship.relationshipId': { $exists: false } },
          { group: { $ne: null } },
        ],
      })
      .toArray()

    let materialized = 0
    let orphaned = 0
    let failed = back.failed

    for (const field of stuck) {
      if (field.group !== null && field.group !== undefined) {
        await MigrateRelationshipRepairUnmaterialized.liftFromGroup(
          systemDb,
          dataDb,
          field,
          logger,
        )
        field.group = null
      }

      const result =
        await MigrateRelationshipRepairUnmaterialized.materializeField(
          systemDb,
          dataDb,
          field,
          now,
          logger,
        )
      if (result === 'materialized') materialized++
      if (result === 'failed') failed++
      if (result === 'orphan') {
        await MigrateRelationshipRepairUnmaterialized.quarantineOrphan(
          systemDb,
          field,
          now,
          logger,
        )
        orphaned++
      }
      if (result === 'deleted') orphaned++
    }

    return {
      summary:
        `${back.rebuilt} definitions com links reconstruídos, ` +
        `${materialized} campos materializados, ${orphaned} órfãos isolados, ` +
        `${failed} com divergência`,
      // Marker only when nothing diverged; pending ones are reprocessed on the next boot.
      keepPending: failed > 0,
    }
  },
})
