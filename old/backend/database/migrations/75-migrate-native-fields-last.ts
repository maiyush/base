/**
 * Migration: native fields (Creator, Created at, Modified at...) to the end
 * of the display orders of existing tables.
 *
 * The table was born with the native fields in front of `fieldOrderList/Form/Filter/
 * Detail`, and each new field went in at the end, after them: "Criador" and "Criado
 * em" showed up before "Nome" in the list, in the form and in Manage fields.
 * Creation already writes the native fields at the end (`FieldOrder` from `shared/`); this one
 * fixes what was written before.
 *
 * Only touches a **factory** order: every native field before every user
 * field. An order someone arranged by hand (native in the middle) stays as is.
 *
 * Idempotent by construction: after the first pass the native fields are already
 * at the end, and `FieldDisplayOrder.nativesLast` returns `null`.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/75-migrate-native-fields-last.ts
 */
import { FieldOrder as FieldDisplayOrder } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'
import type { ObjectId } from 'mongodb'

import type { FieldOrderKey } from './_shared.field-order'
import { FIELD_ORDER_KEYS, FieldOrder } from './_shared.field-order'
import { MigrationRunner } from '../runners/migration-runner'

type TableDocument = Merge<
  Partial<Record<FieldOrderKey, ObjectId[]>>,
  {
    _id: ObjectId
    fields?: ObjectId[]
  }
>

type FieldDocument = { _id: ObjectId; native?: boolean }

await MigrationRunner.runMigration({
  title: 'Campos nativos depois dos campos do usuario nas tabelas existentes',
  marker: 'MIGRATION_NATIVE_FIELDS_LAST_AT',
  async run({ db }): Promise<{ summary: string }> {
    const tables = db.collection<TableDocument>('tables')
    const fieldsCollection = db.collection<FieldDocument>('fields')

    let updated = 0
    const cursor = tables.find(
      {},
      {
        projection: FieldOrder.fieldRefs(1),
      },
    )

    for await (const table of cursor) {
      const fieldIds = table.fields ?? []
      if (fieldIds.length === 0) continue

      const natives = await fieldsCollection
        .find(
          { _id: { $in: fieldIds }, native: true },
          { projection: { _id: 1 } },
        )
        .toArray()
      const nativeIds = new Set(natives.map((field) => String(field._id)))
      if (nativeIds.size === 0) continue

      const set: Partial<Record<FieldOrderKey, ObjectId[]>> = {}
      for (const key of FIELD_ORDER_KEYS) {
        const order = table[key] ?? []
        const byId = new Map(order.map((id) => [String(id), id]))
        const next = FieldDisplayOrder.nativesLast(
          order.map((id) => String(id)),
          (id) => nativeIds.has(id),
        )
        if (!next) continue
        set[key] = next.flatMap((id) => {
          const original = byId.get(id)
          if (!original) return []
          return [original]
        })
      }

      if (Object.keys(set).length === 0) continue
      await tables.updateOne({ _id: table._id }, { $set: set })
      updated += 1
    }

    return { summary: `tabelas reordenadas: ${updated}` }
  },
})
