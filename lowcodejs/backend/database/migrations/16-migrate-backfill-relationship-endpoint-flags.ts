/**
 * Migration: backfill of the endpoint flags on RELATIONSHIP fields.
 *
 * Ensures `visible` (in `relationship.visible`) and `side`
 * (`relationship.side` = 'source'|'target') on every RELATIONSHIP field that
 * still lacks them, without overwriting existing values and without touching
 * `multiple` (which already exists) nor `relationshipId` (filled by
 * migration 15). `side` is derived by comparing the field's `_id` with
 * `definition.source.field._id` (equal becomes 'source', otherwise 'target'); the
 * detail screen uses `side` to call the `/links` endpoints. Safety net for
 * fields that 15 did not cover.
 *
 * Before the closing assert, removes the orphan RELATIONSHIP Field: `group: null`,
 * without `relationshipId` and outside `table.fields` and `table.groups[].fields`. That
 * field will never be materialized by any migration (15/23 skip it with
 * "tabela source não encontrada"): it is rename/removal garbage that would block
 * the gate forever. Deleting it lets the boot heal itself. Still recoverable
 * fields (in `table.fields` without `relationshipId`, or in a group) are NOT
 * touched; they keep hard-failing until the manual remodel.
 *
 * Idempotent via a marker in the Setting singleton:
 *   MIGRATION_RELATIONSHIP_ENDPOINT_FLAGS_AT
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/16-migrate-backfill-relationship-endpoint-flags.ts
 *   node --import @swc-node/register/esm-register database/migrations/16-migrate-backfill-relationship-endpoint-flags.ts -- --force
 *   (on Docker boot it runs through scripts/migrations/16-migrate-backfill-relationship-endpoint-flags.sh)
 *
 * Environment variables required:
 *   DATABASE_URL - MongoDB connection string
 *   DB_DATABASE  - System database name (fields)
 */

import type { Db } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'

class MigrateBackfillRelationshipEndpointFlags {
  static async backfillSide(systemDb: Db): Promise<number> {
    const fieldsCol = systemDb.collection('fields')
    const defsCol = systemDb.collection('relationship-definitions')

    // Map relationshipId -> _id of the source field (the definition's declaring side).
    const defs = await defsCol.find({}).toArray()
    const sourceFieldByDefinition = new Map<string, string>()
    for (const def of defs) {
      const sourceFieldId = def.source?.field?._id
      if (sourceFieldId) {
        sourceFieldByDefinition.set(String(def._id), String(sourceFieldId))
      }
    }

    const pending = await fieldsCol
      .find({
        type: 'RELATIONSHIP',
        'relationship.relationshipId': { $ne: null },
        'relationship.side': { $exists: false },
      })
      .toArray()

    let updated = 0
    for (const field of pending) {
      const relationshipId = field.relationship?.relationshipId
      if (!relationshipId) continue

      const sourceFieldId = sourceFieldByDefinition.get(String(relationshipId))
      if (!sourceFieldId) continue

      let side = 'target'
      if (String(field._id) === sourceFieldId) side = 'source'

      await fieldsCol.updateOne(
        { _id: field._id },
        { $set: { 'relationship.side': side } },
      )
      updated++
    }

    return updated
  }

  // Removes the orphan RELATIONSHIP Field before the assert: `group: null`, without
  // `relationshipId` and not referenced by any `table.fields` nor
  // `table.groups[].fields`. It is unrecoverable garbage (rename/removal) that would
  // block the gate forever. Self-verifying: only deletes what it confirms has no reference.
  static async pruneOrphanRelationshipFields(systemDb: Db): Promise<number> {
    const fieldsCol = systemDb.collection('fields')
    const tablesCol = systemDb.collection('tables')

    const candidates = await fieldsCol
      .find({
        type: 'RELATIONSHIP',
        group: null,
        $or: [
          { 'relationship.relationshipId': null },
          { 'relationship.relationshipId': { $exists: false } },
        ],
      })
      .toArray()

    type OrphanId = (typeof candidates)[number]['_id']
    const orphanIds: OrphanId[] = []
    for (const field of candidates) {
      const inFields = await tablesCol.findOne(
        { fields: field._id },
        { projection: { _id: 1 } },
      )
      if (inFields) continue

      const inGroups = await tablesCol.findOne(
        { 'groups.fields': field._id },
        { projection: { _id: 1 } },
      )
      if (inGroups) continue

      orphanIds.push(field._id)
    }

    if (orphanIds.length === 0) return 0

    const result = await fieldsCol.deleteMany({ _id: { $in: orphanIds } })
    return result.deletedCount ?? 0
  }

  // Closing assert (zero legacy): no RELATIONSHIP field may be left without
  // `relationshipId` (not materialized) nor with `group` (nested in FIELD_GROUP).
  // While anything is pending, the marker is NOT written; the migration reprocesses on
  // the next boot and the signal stays visible for the operator to run the manual remodel
  // (`migrate:fieldgroup-to-relationship`) or `migrate:relationship`.
  static async countUnmaterialized(systemDb: Db): Promise<number> {
    const fieldsCol = systemDb.collection('fields')
    return fieldsCol.countDocuments({
      type: 'RELATIONSHIP',
      $or: [
        { 'relationship.relationshipId': null },
        { 'relationship.relationshipId': { $exists: false } },
        { group: { $ne: null } },
      ],
    })
  }

  static async backfillFlags(
    systemDb: Db,
  ): Promise<{ visibleRel: number; sideRel: number; formModeRel: number }> {
    const fieldsCol = systemDb.collection('fields')

    // `visible` lives in `relationship.visible` (sub-schema), not at the field level.
    const visibleRel = await fieldsCol.updateMany(
      {
        type: 'RELATIONSHIP',
        relationship: { $ne: null },
        'relationship.visible': { $exists: false },
      },
      { $set: { 'relationship.visible': true } },
    )

    // Missing `formMode` = historical behavior (direct link multi-select).
    // Backfills it explicitly as 'select' so it does not depend on the default.
    const formModeRel = await fieldsCol.updateMany(
      {
        type: 'RELATIONSHIP',
        relationship: { $ne: null },
        'relationship.formMode': { $exists: false },
      },
      { $set: { 'relationship.formMode': 'select' } },
    )

    const sideRel =
      await MigrateBackfillRelationshipEndpointFlags.backfillSide(systemDb)

    return {
      visibleRel: visibleRel.modifiedCount ?? 0,
      sideRel,
      formModeRel: formModeRel.modifiedCount ?? 0,
    }
  }
}

await MigrationRunner.runMigration({
  title: 'Backfill de flags de endpoint (relationship)',
  marker: 'MIGRATION_RELATIONSHIP_ENDPOINT_FLAGS_AT',
  async run({ db: systemDb, logger }) {
    const result =
      await MigrateBackfillRelationshipEndpointFlags.backfillFlags(systemDb)
    const summary = `${result.visibleRel} relationship.visible, ${result.sideRel} relationship.side e ${result.formModeRel} relationship.formMode preenchidos`

    const pruned =
      await MigrateBackfillRelationshipEndpointFlags.pruneOrphanRelationshipFields(
        systemDb,
      )
    if (pruned > 0) {
      logger.item(`${pruned} campo(s) RELATIONSHIP órfão(s) removido(s)`)
    }

    // A pending item holds the marker: the message goes out as an item, before the
    // summary the runner prints.
    const unmaterialized =
      await MigrateBackfillRelationshipEndpointFlags.countUnmaterialized(
        systemDb,
      )
    if (unmaterialized > 0) {
      logger.item(
        `${unmaterialized} campo(s) RELATIONSHIP ainda sem relationshipId ou dentro de grupo. ` +
          `Marker NÃO gravado (reprocessa no próximo boot). Para rodar à mão, execute em ordem ` +
          `scripts/migrations/14, 15 e 16 (ex.: "sh scripts/migrations/16-migrate-backfill-relationship-endpoint-flags.sh --force"); ` +
          `e, para FIELD_GROUP usado como falso-relacionamento, ` +
          `"node --import @swc-node/register/esm-register database/remodels/migrate-fieldgroup-to-relationship.ts --table=<slug> --group=<id|slug> --apply --i-have-backup".`,
      )
      return { summary, keepPending: true }
    }

    return summary
  },
})
