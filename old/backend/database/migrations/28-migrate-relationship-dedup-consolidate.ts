/**
 * Migration: consolidates duplicate RelationshipDefinitions per source field.
 *
 * Migrations 15/23 and the double submit on field create/update created a
 * `RelationshipDefinition` (+ mirror field in the target) WITHOUT checking whether
 * one already existed for that source field. When `field.relationship.relationshipId`
 * was not relinked, re-materialization stacked duplicates. Result: the same
 * source field (e.g. `instituicoes.pais`) with 8 definitions and 8 mirrors
 * (`instituicoes-pais`, `-1` to `-6`) in the target. Cardinality is derived from
 * the `multiple` flags of each side; with divergent mirrors, the same pair resolves
 * as 1:1 AND 1:N, reading from the wrong side (FK vs pivot) and an empty relationship.
 *
 * Dedup key: `source.field._id`. A source field must have AT MOST one
 * definition. Distinct source fields on the same table pair (e.g.
 * `instituicoes.pais` vs `instituicoes.paises`) are legitimate relationships and
 * are NOT merged.
 *
 * For each group of non-trashed definitions with the same `source.field._id`:
 *   1. Elects the canonical one: the one referenced by `sourceField.relationship.relationshipId`;
 *      a tie/missing uses the one with the most links; a new tie uses the oldest (createdAt).
 *   2. Repoints the losers' `relationship-links` to the canonical one
 *      (dedup by sourceId+targetId).
 *   3. Trashes the losing definitions + their mirror fields (target.field._id)
 *      and removes those mirrors from the target table's `fields[]`/`fieldOrder*`.
 *   4. Resyncs the denormalized mirror flags (mirror.multiple/side/
 *      formMode) on both sides of the canonical one from the real `field.multiple`.
 *   5. Relinks the source field to the canonical one (`relationship.relationshipId`).
 *
 * At the end, creates the partial UNIQUE index on `source.field._id` (trashed:false),
 * a hard guarantee against new duplicates; it can only be created after the cleanup.
 *
 * N:N with 0 links are only LOGGED (there is no embedded source to rebuild from;
 * a human decision).
 *
 * Idempotent via a marker in the Setting singleton:
 *   MIGRATION_RELATIONSHIP_DEDUP_AT
 *
 * Usage:
 *   node --import @swc-node/register/esm-register database/migrations/28-migrate-relationship-dedup-consolidate.ts
 *   (on Docker boot it runs through scripts/migrations/28-migrate-relationship-dedup-consolidate.sh)
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (fields, tables, relationship-*)
 */

import type { Merge } from '@lowcodejs/shared'
import type { Db, ObjectId } from 'mongodb'

import { FieldOrder } from './_shared.field-order'
import type { DefinitionDoc, LinkDoc } from './_shared.relationship-migration'
import { MigrationRunner } from '../runners/migration-runner'
import type { TaskLogger } from '../runners/task-logger'

const TITLE =
  'Consolidacao de RelationshipDefinitions duplicadas por campo source'

type FieldDoc = {
  _id: ObjectId
  slug: string
  multiple?: boolean
  relationship?: {
    relationshipId?: ObjectId | null
    mirror?: { multiple?: boolean; visible?: boolean; label?: string } | null
  } | null
}

type DefDoc = Merge<DefinitionDoc, { createdAt?: Date; trashed?: boolean }>

type TableDoc = {
  _id: ObjectId
  fields?: ObjectId[]
  fieldOrderList?: ObjectId[]
  fieldOrderForm?: ObjectId[]
  fieldOrderFilter?: ObjectId[]
  fieldOrderDetail?: ObjectId[]
}

class MigrateRelationshipDedupConsolidate {
  static createdAtMs(def: DefDoc): number {
    if (!def.createdAt) return 0
    return def.createdAt.getTime()
  }

  // Elects the canonical definition of a group (same source.field._id).
  static electCanonical(group: DefDoc[], sourceField: FieldDoc | null): DefDoc {
    const pointed = sourceField?.relationship?.relationshipId
    if (pointed) {
      const match = group.find((d) => d._id.equals(pointed))
      if (match) return match
    }
    // fallback: the oldest (createdAt asc), deterministic and stable.
    const [oldest] = [...group].sort(
      (a, b) =>
        MigrateRelationshipDedupConsolidate.createdAtMs(a) -
        MigrateRelationshipDedupConsolidate.createdAtMs(b),
    )
    // Only a group with more than one definition reaches this point.
    if (!oldest) throw new Error('Grupo de definitions vazio')
    return oldest
  }

  static async consolidateGroup(
    systemDb: Db,
    sourceFieldId: string,
    group: DefDoc[],
    logger: TaskLogger,
  ): Promise<number> {
    const defsCol = systemDb.collection<DefDoc>('relationship-definitions')
    const fieldsCol = systemDb.collection<FieldDoc>('fields')
    const linksCol = systemDb.collection<LinkDoc>('relationship-links')
    const tablesCol = systemDb.collection<TableDoc>('tables')

    const [first] = group
    if (!first) return 0
    const sourceFieldOid = first.source.field._id

    // Link count per def, for the secondary election criterion.
    const linkCounts = new Map<string, number>()
    for (const d of group) {
      linkCounts.set(
        d._id.toString(),
        await linksCol.countDocuments({ relationshipId: d._id }),
      )
    }

    const sourceField = await fieldsCol.findOne({ _id: sourceFieldOid })

    // Election: pointed relationshipId > most links > oldest.
    let canonical = MigrateRelationshipDedupConsolidate.electCanonical(
      group,
      sourceField,
    )
    const maxLinks = Math.max(
      ...group.map((d) => linkCounts.get(d._id.toString()) ?? 0),
    )
    const pointed = sourceField?.relationship?.relationshipId
    const pointedMatch = pointed && group.find((d) => d._id.equals(pointed))
    if (!pointedMatch && maxLinks > 0) {
      canonical =
        group.find(
          (d) => (linkCounts.get(d._id.toString()) ?? 0) === maxLinks,
        ) ?? canonical
    }

    const losers = group.filter((d) => !d._id.equals(canonical._id))
    if (losers.length === 0) return 0

    for (const loser of losers) {
      // 1. Repoints the loser's links to the canonical one, dedup by sourceId+targetId.
      const loserLinks = await linksCol
        .find({ relationshipId: loser._id })
        .toArray()
      for (const link of loserLinks) {
        const dup = await linksCol.findOne({
          relationshipId: canonical._id,
          sourceId: link.sourceId,
          targetId: link.targetId,
        })
        if (dup) {
          await linksCol.deleteOne({ _id: link._id })
        } else {
          await linksCol.updateOne(
            { _id: link._id },
            { $set: { relationshipId: canonical._id } },
          )
        }
      }

      // 2. Trashes the loser's orphan mirror field (target.field._id).
      const mirrorId = loser.target.field._id
      await fieldsCol.updateOne(
        { _id: mirrorId },
        { $set: { trashed: true, trashedAt: new Date() } },
      )

      // 3. Removes the mirror from the target table's fields[]/fieldOrder* (gone from the UI).
      await tablesCol.updateOne(
        { _id: loser.target.table._id },
        {
          $pull: FieldOrder.fieldRefs(mirrorId),
        },
      )

      // 4. Trashes the losing definition.
      await defsCol.updateOne(
        { _id: loser._id },
        { $set: { trashed: true, trashedAt: new Date() } },
      )
    }

    // 5. Relinks the source field to the canonical one (if it diverged).
    await fieldsCol.updateOne(
      { _id: sourceFieldOid },
      { $set: { 'relationship.relationshipId': canonical._id } },
    )

    logger.item(
      `source.field ${sourceFieldId} (${sourceField?.slug ?? '??'}): ` +
        `${losers.length} defs duplicadas consolidadas em ${canonical._id.toString()}`,
    )
    return losers.length
  }

  // Resyncs the denormalized mirror on both sides of a
  // definition from the real `field.multiple` of each side.
  static async resyncMirrors(systemDb: Db, def: DefDoc): Promise<void> {
    const fieldsCol = systemDb.collection<FieldDoc>('fields')
    const sourceField = await fieldsCol.findOne({ _id: def.source.field._id })
    const targetField = await fieldsCol.findOne({ _id: def.target.field._id })
    if (!sourceField || !targetField) return

    const sourceMultiple = Boolean(sourceField.multiple)
    const targetMultiple = Boolean(targetField.multiple)
    const nn = sourceMultiple && targetMultiple

    // N:N uses inline management on both sides; otherwise select. Explicit set
    // (not a conditional spread) so a stale `manage` is not left when the field
    // stops being N:N.
    let formMode: 'select' | 'manage' = 'select'
    if (nn) formMode = 'manage'

    // The source's mirror describes the opposite side (target).
    await fieldsCol.updateOne(
      { _id: sourceField._id },
      {
        $set: {
          'relationship.side': 'source',
          'relationship.mirror.multiple': targetMultiple,
          'relationship.formMode': formMode,
        },
      },
    )
    // The target's mirror describes the opposite side (source).
    await fieldsCol.updateOne(
      { _id: targetField._id },
      {
        $set: {
          'relationship.side': 'target',
          'relationship.mirror.multiple': sourceMultiple,
          'relationship.formMode': formMode,
        },
      },
    )
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_RELATIONSHIP_DEDUP_AT',
  async run({ db, logger }): Promise<string> {
    const systemDb = db

    const defsCol = systemDb.collection<DefDoc>('relationship-definitions')
    const linksCol = systemDb.collection<LinkDoc>('relationship-links')
    const fieldsCol = systemDb.collection<FieldDoc>('fields')

    const defs = await defsCol.find({ trashed: { $ne: true } }).toArray()

    // Groups by source.field._id.
    const groups = new Map<string, DefDoc[]>()
    for (const d of defs) {
      const key = d.source.field._id.toString()
      const arr = groups.get(key) ?? []
      arr.push(d)
      groups.set(key, arr)
    }

    let consolidated = 0
    let groupsFixed = 0
    for (const [sourceFieldId, group] of groups) {
      if (group.length <= 1) continue
      const removed =
        await MigrateRelationshipDedupConsolidate.consolidateGroup(
          systemDb,
          sourceFieldId,
          group,
          logger,
        )
      if (removed > 0) {
        consolidated += removed
        groupsFixed++
      }
    }

    // Resyncs the mirror flags of every surviving definition.
    const survivors = await defsCol.find({ trashed: { $ne: true } }).toArray()
    for (const def of survivors) {
      await MigrateRelationshipDedupConsolidate.resyncMirrors(systemDb, def)
    }

    // Report: N:N (both multiple) with 0 links, no source to rebuild from.
    let nnZeroLinks = 0
    for (const def of survivors) {
      const sf = await fieldsCol.findOne({ _id: def.source.field._id })
      const tf = await fieldsCol.findOne({ _id: def.target.field._id })
      if (Boolean(sf?.multiple) && Boolean(tf?.multiple)) {
        const count = await linksCol.countDocuments({
          relationshipId: def._id,
        })
        if (count === 0) {
          nnZeroLinks++
          logger.item(
            `N:N sem links (revisar manualmente): ${def.name ?? def._id.toString()}`,
          )
        }
      }
    }

    // Partial UNIQUE index: hard guarantee of 1 def per source field. Only here,
    // after the cleanup (with duplicates still in the database, the creation would fail).
    await defsCol.createIndex(
      { 'source.field._id': 1 },
      {
        unique: true,
        partialFilterExpression: { trashed: false },
        name: 'uniq_source_field_not_trashed',
      },
    )

    return (
      `${groupsFixed} grupos consolidados (${consolidated} defs duplicadas trashadas), ` +
      `${survivors.length} definitions ativas, ${nnZeroLinks} N:N sem links reportadas`
    )
  },
})
