/**
 * Migration: deletes the legacy native field `trashed` (`type: 'TRASHED'`), which
 * migration 07 left behind.
 *
 * 07 replaced the row trash from the `trashed` boolean with `trashedAt` (`!= null`
 * => in the trash) and `status` ('draft' | 'published'), `$unset` the boolean on
 * every row and its commit **removed** `TRASHED` from `FIELD_TYPE` and the
 * two native entries (root and group). What it did not do was delete the
 * `Field` documents that described that field, nor the references to them in
 * `table.fields`, `table.groups[].fields` and `fieldOrder*` -- metadata of a
 * field that no longer exists in any row.
 *
 * The orphan stayed invisible for two months because the root table schema is read from
 * the already persisted `_schema`, where the path was written as `{ type: 'Boolean' }`
 * -- a form Mongoose accepts. The **group** one is rebuilt on every row read
 * (`model-builder.service.ts`, `Embedded` branch -> `schema.build(group.fields)`),
 * and there the orphan `Field` reaches the schema-builder's `BY_TYPE`. While the map
 * had the `|| 'String'` fallbacks this went unnoticed; when it became total
 * over `FIELD_TYPE`, it became a `TypeError` -- 500 on every listing of a table with
 * a field group (Kanban, which always has one).
 *
 * Deletes for good instead of sending it to the trash: a trashed field shows up on the
 * fields screen and can be **restored**, which would bring back the nonexistent type
 * and with it the same 500.
 *
 * Idempotent by construction (on the second pass there is no `type: 'TRASHED'`) and via
 * a marker in the instance Setting:
 *   - MIGRATION_DROP_LEGACY_TRASHED_FIELD_AT
 *
 * Usage:
 *   Dev: node --import @swc-node/register/esm-register database/migrations/46-migrate-drop-legacy-trashed-field.ts
 *   Prod: node database/migrations/46-migrate-drop-legacy-trashed-field.js
 */

import type { ObjectId, UpdateFilter } from 'mongodb'

import { FIELD_ORDER_KEYS } from './_shared.field-order'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Limpeza do campo nativo legado (trashed)'

/** Value `FIELD_TYPE` had before migration 07's commit. */
const LEGACY_TYPE = 'TRASHED'

type FieldDocument = {
  _id: ObjectId
  slug: string
}

type GroupDocument = {
  slug?: string
  fields?: ObjectId[] | null
}

type TableDocument = {
  _id: ObjectId
  slug?: string
  fields?: ObjectId[] | null
  groups?: GroupDocument[] | null
  fieldOrderList?: ObjectId[] | null
  fieldOrderForm?: ObjectId[] | null
  fieldOrderFilter?: ObjectId[] | null
  fieldOrderDetail?: ObjectId[] | null
}

class MigrateDropLegacyTrashedField {
  /** The legacy ids present in one of the table's reference lists. */
  static legacyIdsIn(
    list: ObjectId[] | null | undefined,
    slugById: ReadonlyMap<string, string>,
  ): ObjectId[] {
    if (!Array.isArray(list)) return []
    return list.filter((id) => slugById.has(String(id)))
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: 'MIGRATION_DROP_LEGACY_TRASHED_FIELD_AT',
  async run({ db, logger }): Promise<string> {
    const fields = db.collection<FieldDocument>('fields')
    const tables = db.collection<TableDocument>('tables')

    const legacy = await fields
      .find({ type: LEGACY_TYPE }, { projection: { slug: 1 } })
      .toArray()

    if (legacy.length === 0) return 'nenhum campo legado encontrado'

    // The `_schema` is keyed by the field **slug**, never by id: to know
    // which path to delete we need the slug of each orphan.
    const slugById = new Map(
      legacy.map((field) => [String(field._id), field.slug]),
    )
    const ids = legacy.map((field) => field._id)

    logger.item(`${ids.length} campo(s) com type "${LEGACY_TYPE}"`)

    const affected = await tables
      .find({
        $or: [
          { fields: { $in: ids } },
          { 'groups.fields': { $in: ids } },
          ...FIELD_ORDER_KEYS.map((key) => ({ [key]: { $in: ids } })),
        ],
      })
      .toArray()

    let rootCleaned = 0
    let groupsCleaned = 0

    for (const table of affected) {
      // `$pull` removes the reference; `$unset` removes the path it generated in the
      // persisted `_schema`. Both in the same update so the table is never
      // in an intermediate state -- with the path but no field, or the opposite.
      const pull: Record<string, { $in: ObjectId[] }> = {}
      const unset: Record<string, ''> = {}

      const root = MigrateDropLegacyTrashedField.legacyIdsIn(
        table.fields,
        slugById,
      )
      if (root.length > 0) {
        pull['fields'] = { $in: root }
        for (const id of root) unset[`_schema.${slugById.get(String(id))}`] = ''
        rootCleaned++
      }

      for (const key of FIELD_ORDER_KEYS) {
        const inOrder = MigrateDropLegacyTrashedField.legacyIdsIn(
          table[key],
          slugById,
        )
        if (inOrder.length > 0) pull[key] = { $in: inOrder }
      }

      // Numeric index instead of the positional `$[]`: the group `_schema` needs
      // the same index, and `$[]` cannot build the `$unset` path.
      const groups = table.groups ?? []
      for (const [index, group] of groups.entries()) {
        const inGroup = MigrateDropLegacyTrashedField.legacyIdsIn(
          group.fields,
          slugById,
        )
        if (inGroup.length === 0) continue

        pull[`groups.${index}.fields`] = { $in: inGroup }
        for (const id of inGroup) {
          unset[`groups.${index}._schema.${slugById.get(String(id))}`] = ''
        }
        groupsCleaned++
      }

      const update: UpdateFilter<TableDocument> = {}
      if (Object.keys(pull).length > 0) update.$pull = pull
      if (Object.keys(unset).length > 0) update.$unset = unset
      if (Object.keys(update).length === 0) continue

      await tables.updateOne({ _id: table._id }, update)
      logger.item(`${table.slug ?? table._id}: referências removidas`)
    }

    // Last: while the document exists, a pass interrupted midway
    // reprocesses from scratch on the next one and finishes the job.
    const deleted = await fields.deleteMany({ _id: { $in: ids } })

    return `${deleted.deletedCount} campo(s) apagado(s), ${rootCleaned} tabela(s) e ${groupsCleaned} grupo(s) limpos`
  },
})
