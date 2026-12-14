/**
 * Migration: promotes RELATIONSHIP fields nested in FIELD_GROUP to the table's
 * top level (RELATIONSHIP is always top-level, §2).
 *
 * The old model allowed creating a RELATIONSHIP inside a group. This migration
 * undoes that BEFORE the embedded-to-links conversion (migration 15):
 *  1. Removes the field from `table.groups[].fields[]` and adds it to `table.fields`
 *     + `fieldOrder*`; sets `field.group = null`.
 *  2. Data (lift + dedup union): for each row, merges (dedup) the field's ObjectIds
 *     across every item of the group subdoc into a top-level array `row[field.slug]`
 *     and removes the field from each group item.
 *
 * Does not create definitions/links nor touch `_schema`: migration 15 (which runs
 * next) processes the now top-level field and finishes the pivot.
 *
 * Idempotent: fields already top-level (group null) are ignored; re-running is a no-op.
 * The marker is only written if no field fails.
 *
 * Idempotent via a marker in the Setting singleton:
 *   MIGRATION_RELATIONSHIP_LIFT_OUT_AT
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/14-migrate-relationship-lift-out-of-groups.ts
 *   node --import @swc-node/register/esm-register database/migrations/14-migrate-relationship-lift-out-of-groups.ts -- --force
 *   (on Docker boot it runs through scripts/migrations/14-migrate-relationship-lift-out-of-groups.sh)
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (fields, tables)
 *   DB_DATA_DATABASE - Data database name (dynamic row collections)
 */

import type { QueryValue } from '@lowcodejs/shared'
import { ObjectId, type Db } from 'mongodb'

import { FieldOrder } from './_shared.field-order'
import { RelationshipMigration } from './_shared.relationship-migration'
import type { MigrationOutcome } from '../runners/migration-runner'
import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

const TITLE = 'Relacionamentos: lift para fora de grupos'

type FieldDoc = {
  _id: ObjectId
  slug: string
  type?: string
  group?: { slug?: string } | null
}

type TableGroup = {
  slug: string
  fields?: ObjectId[]
}

type TableDoc = {
  _id: ObjectId
  slug: string
  groups?: TableGroup[]
}

class MigrateRelationshipLiftOutOfGroups {
  static async liftField(
    systemDb: Db,
    dataDb: Db,
    field: FieldDoc,
    logger: TaskLogger,
  ): Promise<'lifted' | 'skipped'> {
    const tablesCol = systemDb.collection<TableDoc>('tables')
    const fieldsCol = systemDb.collection<FieldDoc>('fields')

    const table = await tablesCol.findOne({ 'groups.fields': field._id })
    if (!table) {
      logger.item(`${field.slug}: grupo de origem não encontrado, pulado`)
      return 'skipped'
    }

    const group = (table.groups ?? []).find((g) =>
      (g.fields ?? []).some((id) => id.toString() === field._id.toString()),
    )
    if (!group) {
      logger.item(`${field.slug}: grupo de origem não encontrado, pulado`)
      return 'skipped'
    }

    // 1. Removes the field from the group and adds it top-level.
    await tablesCol.updateOne(
      { _id: table._id, 'groups.slug': group.slug },
      { $pull: { 'groups.$.fields': field._id } },
    )
    await tablesCol.updateOne(
      { _id: table._id },
      {
        $addToSet: FieldOrder.fieldRefs(field._id),
      },
    )
    await fieldsCol.updateOne({ _id: field._id }, { $set: { group: null } })

    // 2. Data lift: merges (dedup) the field's ObjectIds across every item of the
    // group subdoc into a top-level array and removes the field from each item.
    const dataCol = dataDb.collection(table.slug)
    const rows = await dataCol
      .find({ [group.slug]: { $type: 'array' } })
      .toArray()

    let touchedRows = 0
    for (const row of rows) {
      const items = row[group.slug]
      if (!Array.isArray(items) || items.length === 0) continue

      const union: string[] = []
      const seen = new Set<string>()
      const cleanedItems = items.map((item): QueryValue => {
        if (item === null || typeof item !== 'object') return item
        const record = { ...item }
        for (const id of RelationshipMigration.toIdArray(record[field.slug])) {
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
        { $set: { [group.slug]: cleanedItems, [field.slug]: objectIds } },
      )
      touchedRows++
    }

    logger.item(`${field.slug}: promovido (${touchedRows} rows ajustadas)`)
    return 'lifted'
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RELATIONSHIP_LIFT_OUT_AT',
  withDataConnection: true,
  async run({ db, dataDb: rawDataDb, logger }): Promise<MigrationOutcome> {
    const systemDb = db
    if (!rawDataDb) throw new Error('withDataConnection sem database de dados')
    const dataDb = rawDataDb

    const fieldsCol = systemDb.collection<FieldDoc>('fields')
    // RELATIONSHIP still inside a group (group set).
    const nestedFields = await fieldsCol
      .find({
        type: 'RELATIONSHIP',
        group: { $nin: [null] },
        'group.slug': { $exists: true },
      })
      .toArray()

    let lifted = 0
    let skipped = 0
    for (const field of nestedFields) {
      const result = await MigrateRelationshipLiftOutOfGroups.liftField(
        systemDb,
        dataDb,
        field,
        logger,
      )
      if (result === 'lifted') lifted++
      if (result === 'skipped') skipped++
    }

    return {
      summary: `${lifted} promovidos, ${skipped} pulados`,
      keepPending: skipped > 0,
    }
  },
})
