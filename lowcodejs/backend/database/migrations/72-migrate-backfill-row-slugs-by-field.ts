/**
 * Fills the null `sharedRowSlug` of the rows of tables that already have a slug field.
 *
 * Configuring the "Campo para slug da URL de registro" (or the title, which is the
 * fallback) on an already populated table did not redo the slug of the existing rows:
 * `/tables/:slug/<row-slug>` returned 404 until each record was saved again. The
 * table update started redoing the slugs when the field changes; this migration
 * covers the tables configured before that.
 *
 * Uses the same field choice as the runtime (`TitleFields.rowSlugField`) and only touches a row
 * with a null slug -- a link that already exists keeps working. Mongo only, like 70.
 *
 * Idempotent: a row with a slug is not touched.
 *
 *   Docker: runs on its own on boot (`docker-entry-point.sh`)
 *   Dev: node --import @swc-node/register/esm-register \
 *          database/migrations/72-migrate-backfill-row-slugs-by-field.ts
 */
import { TitleFields } from '@lowcodejs/shared'

import DateService from '#services/date/date.service'
import SlugService from '#services/slug/slug.service'

import { MigrationRunner } from '../runners/migration-runner'

// Outside the DI container: SlugService is pure (constructor without arguments).
const slugService = new SlugService(new DateService())

type FieldDoc = {
  _id: string
  slug?: unknown
  type?: unknown
  format?: unknown
  trashed?: unknown
}

type TableDoc = {
  slug?: unknown
  workspace?: unknown
  fields?: unknown
  rowSlugFieldId?: unknown
  layoutFields?: { title?: unknown } | null
}

await MigrationRunner.runMigration({
  title: 'Slug amigavel das rows de tabelas com campo de slug',
  marker: 'MIGRATION_ROW_SLUG_BY_FIELD_AT',
  withDataConnection: true,
  async run({ db, dataDbOf, logger }): Promise<string> {
    const tables = await db
      .collection<TableDoc>('tables')
      .find(
        { trashed: { $ne: true } },
        {
          projection: {
            slug: 1,
            workspace: 1,
            fields: 1,
            rowSlugFieldId: 1,
            layoutFields: 1,
          },
        },
      )
      .toArray()
    let total = 0

    for (const table of tables) {
      const { slug } = table
      if (typeof slug !== 'string' || slug.length === 0) continue

      let fieldIds: unknown[] = []
      if (Array.isArray(table.fields)) fieldIds = table.fields
      if (fieldIds.length === 0) continue

      const fieldDocs = await db
        .collection<FieldDoc>('fields')
        .find({ _id: { $in: fieldIds.map((id) => String(id)) } })
        .toArray()
      const candidates = fieldDocs.map((field) => {
        let format: string | null = null
        if (typeof field.format === 'string') format = field.format
        return {
          _id: String(field._id),
          slug: String(field.slug ?? ''),
          type: String(field.type ?? ''),
          format,
          trashed: field.trashed === true,
        }
      })

      let rowSlugFieldId: string | null = null
      if (table.rowSlugFieldId) rowSlugFieldId = String(table.rowSlugFieldId)
      let layoutTitle: string | null = null
      if (table.layoutFields?.title)
        layoutTitle = String(table.layoutFields.title)

      const field = TitleFields.rowSlugField({
        layoutFieldsTitle: layoutTitle,
        rowSlugFieldId,
        fields: candidates,
      })
      if (!field || !field.slug) continue

      const tableDb = await dataDbOf(table)
      if (!tableDb) continue
      const exists = await tableDb.listCollections({ name: slug }).hasNext()
      if (!exists) continue

      const collection = tableDb.collection(slug)
      const taken = await collection.distinct('sharedRowSlug', {
        sharedRowSlug: { $type: 'string' },
      })
      const used = new Set(
        taken.filter((value): value is string => typeof value === 'string'),
      )

      const pending = await collection
        .find(
          { sharedRowSlug: null },
          { projection: { _id: 1, [field.slug]: 1 } },
        )
        .toArray()

      let filled = 0
      for (const row of pending) {
        const source = row[field.slug]
        if (typeof source !== 'string' || !source.trim()) continue
        // Only the candidates of the same base: passing every slug for each row
        // would be quadratic over the whole table.
        const base = slugService.unique(source, [])
        let next = base
        if (used.has(base)) {
          const sameBase = [...used].filter((item) => item.startsWith(base))
          next = slugService.unique(source, sameBase)
        }
        used.add(next)
        await collection.updateOne(
          { _id: row._id },
          { $set: { sharedRowSlug: next } },
        )
        filled += 1
      }

      if (filled === 0) continue
      total += filled
      logger.item(`${slug}: ${filled} row(s)`)
    }

    if (total === 0) return 'nenhuma row sem slug'
    return `${total} row(s) com slug preenchido`
  },
})
