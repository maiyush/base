/**
 * Migration: backfill of the denormalized mirror (`relationship.mirror`) on
 * RELATIONSHIP fields.
 *
 * `RelationshipStorage.roleOfField` derives the storage role (OWNS_FK /
 * REVERSE / PIVOT) from `field.relationship.mirror.multiple` (the `multiple` of
 * the field on the opposite side). Without that mirror, `roleOfField` returns
 * `null` and the row read/write/schema fall back to the legacy path (pivot),
 * which diverges from the `/links` endpoint family (which uses `isPivot` read
 * from the DB): 1:1/1:N relationships become inconsistent (data in the pivot,
 * the screen reads the FK).
 *
 * For each `relationship-definitions`, reads both endpoint fields and writes on
 * each one the `relationship.mirror` of the OPPOSITE side:
 *   - source.relationship.mirror = { multiple, visible, label } of the target
 *   - target.relationship.mirror = { multiple, visible, label } of the source
 * `multiple` comes from the field (source of truth for cardinality); `visible`/`label`
 * come from the definition's endpoint. Derived, rewritten idempotently.
 *
 * Runs AFTER 16 (endpoint flags) and 17 (links to FK). Idempotent via a marker
 * in the Setting singleton:
 *   MIGRATION_RELATIONSHIP_MIRROR_AT
 *
 * Usage:
 *   node --import @swc-node/register/esm-register \
 *     database/migrations/18-migrate-backfill-relationship-mirror.ts
 *   (with --force it re-runs ignoring the marker)
 *
 * Environment variables required:
 *   DATABASE_URL - MongoDB connection string
 *   DB_DATABASE  - System database name (fields, relationship-definitions)
 */

import type { Db, ObjectId } from 'mongodb'

import type { DefinitionDoc, Endpoint } from './_shared.relationship-migration'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Backfill do espelho denormalizado (relationship.mirror)'

type FieldDoc = {
  _id: ObjectId
  name?: string
  multiple?: boolean
}

type MirrorFragment = {
  multiple: boolean
  visible: boolean
  label: string | null
}

class MigrateBackfillRelationshipMirror {
  // Mirror of the opposite side: cardinality comes from the field (authoritative); visible
  // from the definition's endpoint; label from the field name (falling back to the
  // endpoint label). A missing `field` (orphan def) returns null; skipped by the caller.
  static mirrorOf(
    oppositeField: FieldDoc | null,
    oppositeEndpoint: Endpoint,
  ): MirrorFragment | null {
    if (!oppositeField) return null
    let label = oppositeField.name ?? null
    if (!label) label = oppositeEndpoint.label ?? null
    return {
      multiple: Boolean(oppositeField.multiple),
      visible: Boolean(oppositeEndpoint.visible),
      label,
    }
  }

  static async backfillMirror(systemDb: Db): Promise<number> {
    const fieldsCol = systemDb.collection<FieldDoc>('fields')
    const defsCol = systemDb.collection<DefinitionDoc>(
      'relationship-definitions',
    )

    const defs = await defsCol.find({}).toArray()
    let updated = 0

    for (const def of defs) {
      const sourceField = await fieldsCol.findOne({
        _id: def.source.field._id,
      })
      const targetField = await fieldsCol.findOne({
        _id: def.target.field._id,
      })

      const sourceMirror = MigrateBackfillRelationshipMirror.mirrorOf(
        targetField,
        def.target,
      )
      if (sourceMirror) {
        await fieldsCol.updateOne(
          { _id: def.source.field._id },
          { $set: { 'relationship.mirror': sourceMirror } },
        )
        updated++
      }

      const targetMirror = MigrateBackfillRelationshipMirror.mirrorOf(
        sourceField,
        def.source,
      )
      if (targetMirror) {
        await fieldsCol.updateOne(
          { _id: def.target.field._id },
          { $set: { 'relationship.mirror': targetMirror } },
        )
        updated++
      }
    }

    return updated
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RELATIONSHIP_MIRROR_AT',
  async run({ db }): Promise<string> {
    const systemDb = db

    const updated =
      await MigrateBackfillRelationshipMirror.backfillMirror(systemDb)

    return `${updated} campo(s) com relationship.mirror preenchido`
  },
})
