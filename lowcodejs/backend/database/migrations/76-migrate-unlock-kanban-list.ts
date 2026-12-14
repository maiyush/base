/**
 * Migration: unlocks the `lista` field of KANBAN tables.
 *
 * The Kanban template
 * (`app/extensions/core/tools/clone-table/templates/kanban-template.ts`) created
 * `lista` with the template fields' default `locked: true`. A locked
 * field refuses to change `dropdown` (403 FIELD_LOCKED), and its options are the
 * board columns: whoever created the board from the template could not create, rename, color
 * nor reorder a column. The template already creates it unlocked; this one fixes what was
 * written before.
 *
 * Only touches the `lista` DROPDOWN field, non-native, of a KANBAN table.
 *
 * Idempotent by construction: the filter only picks a field that is still locked.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/76-migrate-unlock-kanban-list.ts
 */
import type { ObjectId } from 'mongodb'

import { MigrationRunner } from '../runners/migration-runner'

type TableDocument = { _id: ObjectId; fields?: ObjectId[] }

type FieldDocument = {
  _id: ObjectId
  slug?: string
  type?: string
  locked?: boolean
  native?: boolean
}

await MigrationRunner.runMigration({
  title: 'Campo lista das tabelas Kanban destravado',
  marker: 'MIGRATION_UNLOCK_KANBAN_LIST_AT',
  async run({ db }): Promise<{ summary: string }> {
    const tables = db.collection<TableDocument>('tables')
    const fields = db.collection<FieldDocument>('fields')

    let unlocked = 0
    const cursor = tables.find(
      { style: 'KANBAN' },
      { projection: { fields: 1 } },
    )

    for await (const table of cursor) {
      const fieldIds = table.fields ?? []
      if (fieldIds.length === 0) continue

      const result = await fields.updateMany(
        {
          _id: { $in: fieldIds },
          slug: 'lista',
          type: 'DROPDOWN',
          locked: true,
          native: { $ne: true },
        },
        { $set: { locked: false } },
      )
      unlocked += result.modifiedCount
    }

    return { summary: `campos destravados: ${unlocked}` }
  },
})
