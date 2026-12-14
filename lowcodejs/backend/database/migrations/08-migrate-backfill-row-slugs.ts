/**
 * Migration: backfill `sharedRowSlug` in existing dynamic rows.
 *
 * The record's friendly link (`/tables/:slug/:rowSlug`) is resolved in the
 * backend by a strict lookup on `{ sharedRowSlug }` (no dynamic slugify at read
 * time). So records created BEFORE the table had `rowSlugFieldId` configured
 * have a null `sharedRowSlug` and the friendly URL returns 404.
 *
 * This migration walks ALL tables and generates the `sharedRowSlug` of the
 * records that still lack it, from the value of the slug field, using the SAME
 * algorithm as the row create/update (`FieldSlug`). For tables WITHOUT
 * `rowSlugFieldId` (old tables), it falls back: takes the first active
 * TEXT_SHORT field, PERSISTS it in `table.rowSlugFieldId` (so new records also
 * get a slug at runtime) and uses it as the backfill source.
 *
 * Idempotent: only fills what is missing (never overwrites an existing slug nor
 * an already set rowSlugFieldId, skips records in the trash and records with no
 * value in the field). Markers in the Setting avoid the full scan on every boot:
 *   MIGRATION_ROW_SLUG_BACKFILL_AT
 *   MIGRATION_ROW_SLUG_BACKFILL_FALLBACK_AT   (re-runs once applying the fallback)
 *   MIGRATION_ROW_SLUG_BACKFILL_UNIVERSAL_AT  (re-runs once re-applying the
 *                                             universal backfill after the
 *                                             per-style heal removed the slugs of
 *                                             DOCUMENT/FORUM/etc.)
 *
 * Re-running is safe and needed when a MASTER enables the slug field on a table
 * ALREADY populated after the first backfill; use `--force`.
 *
 * Usage:
 *   node ... 08-migrate-backfill-row-slugs.ts            # backfill (skips if the marker is set)
 *   node ... 08-migrate-backfill-row-slugs.ts --force    # re-runs ignoring the marker
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (tables/fields/settings)
 *   DB_DATA_DATABASE - Data database name (dynamic row collections)
 */

import { FIELD_TYPE } from '@lowcodejs/shared'
import type { QueryValue } from '@lowcodejs/shared'
import type { Collection, Db, Document } from 'mongodb'

import DateService from '#services/date/date.service'
import SlugService from '#services/slug/slug.service'

import { DataCollections } from './_shared.data-collections'
import { MigrationRunner } from '../runners/migration-runner'

const TITLE = 'Slugs amigáveis das rows'

// The migration runs outside the DI container, so it instantiates directly. SlugService
// is pure (constructor without arguments), so `new` here is safe.
const slugService = new SlugService(new DateService())

type MigrationStats = {
  tablesProcessed: number
  rowsUpdated: number
  fieldsAssigned: number
}

class MigrateBackfillRowSlugs {
  // Resolves the key of the column used as the slug source in a table. When the table
  // already has rowSlugFieldId configured, uses that field. Otherwise (old table), takes
  // the first active TEXT_SHORT field in table.fields order, PERSISTS that field in
  // table.rowSlugFieldId (so new rows also get a slug at runtime) and returns
  // its slug. Returns null when there is no applicable slug field.
  static async resolveSlugFieldKey(
    tablesCol: Collection,
    fieldsCol: Collection,
    table: Document,
  ): Promise<{ fieldSlug: string; assigned: boolean } | null> {
    if (table.rowSlugFieldId) {
      const field = await fieldsCol.findOne({ _id: table.rowSlugFieldId })
      const fieldSlug = field?.slug
      if (typeof fieldSlug !== 'string' || fieldSlug.length === 0) return null
      return { fieldSlug, assigned: false }
    }

    let fieldIds = []
    if (Array.isArray(table.fields)) fieldIds = table.fields
    if (fieldIds.length === 0) return null

    const fields = await fieldsCol.find({ _id: { $in: fieldIds } }).toArray()
    const byId = new Map(fields.map((field) => [String(field._id), field]))

    for (const fieldId of fieldIds) {
      const field = byId.get(String(fieldId))
      if (!field) continue
      if (field.type !== FIELD_TYPE.TEXT_SHORT) continue
      if (field.trashed === true) continue

      const fieldSlug = field.slug
      if (typeof fieldSlug !== 'string' || fieldSlug.length === 0) continue

      await tablesCol.updateOne(
        { _id: table._id },
        { $set: { rowSlugFieldId: field._id } },
      )

      return { fieldSlug, assigned: true }
    }

    return null
  }

  // Fills sharedRowSlug in a single data collection. Returns how many rows were
  // updated. Does not touch rows with a slug already set, in the trash or without a value.
  static async backfillCollection(
    dataDb: Db,
    slug: string,
    fieldSlug: string,
  ): Promise<number> {
    const collection = dataDb.collection(slug)

    // Seed of the set of slugs already in use (keeps newly generated ones unique).
    const existing = await collection.distinct('sharedRowSlug')
    const used = new Set<string>()
    for (const value of existing) {
      if (typeof value === 'string' && value.length > 0) used.add(value)
    }

    const candidates = await collection
      .find({
        $and: [
          {
            $or: [
              { sharedRowSlug: { $exists: false } },
              { sharedRowSlug: null },
            ],
          },
          { $or: [{ trashedAt: { $exists: false } }, { trashedAt: null }] },
        ],
      })
      .toArray()

    let rowsUpdated = 0

    for (const row of candidates) {
      const raw: QueryValue = row[fieldSlug]
      if (raw === null || raw === undefined || raw === '') continue

      const generated = slugService.unique(String(raw), Array.from(used))
      used.add(generated)

      await collection.updateOne(
        { _id: row._id },
        { $set: { sharedRowSlug: generated } },
      )
      rowsUpdated++
    }

    return rowsUpdated
  }
}

await MigrationRunner.runMigration({
  title: TITLE,
  marker: [
    'MIGRATION_ROW_SLUG_BACKFILL_AT',
    'MIGRATION_ROW_SLUG_BACKFILL_FALLBACK_AT',
    'MIGRATION_ROW_SLUG_BACKFILL_UNIVERSAL_AT',
  ],
  withDataConnection: true,
  async run({ db, dataDb: rawDataDb, logger }): Promise<string> {
    const systemDb = db
    if (!rawDataDb) throw new Error('withDataConnection sem database de dados')
    const dataDb = rawDataDb

    const tablesCol = systemDb.collection('tables')
    const fieldsCol = systemDb.collection('fields')

    // Sweeps ALL tables: those that already have rowSlugFieldId use the current field; the
    // old ones (without rowSlugFieldId) get the first active TEXT_SHORT through the fallback.

    const stats: MigrationStats = {
      tablesProcessed: 0,
      rowsUpdated: 0,
      fieldsAssigned: 0,
    }

    await DataCollections.forEachDataCollection(
      systemDb,
      () => dataDb,
      {},
      async (table, _tableDb, slug) => {
        // Resolves the slug field -> column key (field.slug) in the row, falling
        // back to the first active TEXT_SHORT in tables without rowSlugFieldId.
        const resolved = await MigrateBackfillRowSlugs.resolveSlugFieldKey(
          tablesCol,
          fieldsCol,
          table,
        )
        if (!resolved) {
          logger.item(`${slug}: sem campo TEXT_SHORT, pulada`)
          return
        }

        if (resolved.assigned) stats.fieldsAssigned++

        const rowsUpdated = await MigrateBackfillRowSlugs.backfillCollection(
          dataDb,
          slug,
          resolved.fieldSlug,
        )

        stats.tablesProcessed++
        stats.rowsUpdated += rowsUpdated

        let tag = ''
        if (resolved.assigned) tag = ' (campo de slug atribuído)'
        logger.item(`${slug}: slug gerado em ${rowsUpdated} rows${tag}`)
      },
    )

    return `${stats.tablesProcessed} tabelas, ${stats.rowsUpdated} rows, ${stats.fieldsAssigned} campos atribuídos`
  },
})
