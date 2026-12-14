/**
 * Migration: sanitizes field slugs with special characters.
 *
 * Before commit `eb672abe`, field creation used
 * `slugify(name, { lower: true, trim: true })`, without `strict`. slugify's
 * internal allowlist keeps `. : $ * _ ~ ( ) ' " ! @`, so a field
 * named "Processo SEI n°.:" became `slug = "processo-sei-n."`.
 *
 * That slug is used as a KEY of the row document. Any `$set` with a dot in the
 * name becomes dot notation and Mongo refuses it:
 *
 *   MongoServerError: The update path 'processo-sei-n.' contains an empty
 *   field name, which is not allowed. (code 56, EmptyFieldName)
 *
 * The current code (`FieldSlug`, with `strict: true`) can no longer generate those
 * slugs. This migration cleans up the debt: renames the slug of each field outside
 * `FIELD_SLUG_PATTERN`, keeping the `name`/label as the user typed it and
 * moving the already written values to the new key.
 *
 * Places updated per renamed field:
 *   - `fields.slug` (+ `fields.group.slug` when the field is a FIELD_GROUP)
 *   - `fields.relationship.field.slug`: denormalized copy in other fields
 *   - `tables._schema` (top-level) or `tables.groups[]._schema` (group field)
 *   - `tables.fieldOrder{List,Form,Filter,Detail}`, `tables.order.field`,
 *     `tables.layoutFields.*`, `tables.groups[].slug`
 *   - cascade-dropdown plugin configs
 *   - the key in the rows of the table's collection (data DB)
 *
 * `$rename` does NOT work here: with a dot in the name, every path operator breaks.
 * The rename uses `$setField`/`$unsetField`/`$getField` (MongoDB 5.0+), which
 * treat the field name literally.
 *
 * Native fields are skipped: `_id`, `createdAt`, `updatedAt` and `trashedAt`
 * violate `FIELD_SLUG_PATTERN` by design.
 *
 * Marker: MIGRATION_FIELD_SLUG_SANITIZE_AT
 *
 * Usage:
 *   node ... 29-migrate-sanitize-field-slugs.ts             # skips if the marker is set
 *   node ... 29-migrate-sanitize-field-slugs.ts --dry-run   # only lists, does not write
 *   node ... 29-migrate-sanitize-field-slugs.ts --force     # ignores the marker
 *
 * Environment variables required:
 *   DATABASE_URL     - MongoDB connection string
 *   DB_DATABASE      - System database name (tables/fields/settings)
 *   DB_DATA_DATABASE - Data database name (dynamic row collections)
 */

import { FIELD_TYPE } from '@lowcodejs/shared'
import type { Collection, Db, Document } from 'mongodb'
import { ObjectId } from 'mongodb'

import DateService from '#services/date/date.service'
import SlugService from '#services/slug/slug.service'

import { FIELD_ORDER_KEYS } from './_shared.field-order'
import { MigrationRunner } from '../runners/migration-runner'

const DRY_RUN = process.argv.includes('--dry-run')

// The migration runs outside the DI container, so it instantiates directly. SlugService
// is pure (constructor without arguments), so `new` here is safe.
const slugService = new SlugService(new DateService())

const CASCADE_COLLECTION = 'cascade_dropdown_field_configs'

// `table.layoutFields` keys that hold a field slug.
const LAYOUT_FIELD_KEYS = [
  'title',
  'description',
  'cover',
  'category',
  'startDate',
  'endDate',
  'color',
  'participants',
  'reminder',
]

type Rename = {
  fieldId: ObjectId
  name: string
  oldSlug: string
  newSlug: string
  // Slug of the group that owns the field; null when the field is top-level.
  groupSlug: string | null
  // true when the field itself is a FIELD_GROUP (the slug also names the group).
  isGroup: boolean
}

type Stats = {
  tables: number
  fields: number
  rows: number
}

class MigrateSanitizeFieldSlugs {
  // Aggregation expression that renames a key inside `input`, treating the
  // name literally (works with a dot/dollar sign, unlike `$rename`).
  static renameKey(
    input: string,
    oldKey: string,
    newKey: string,
  ): Record<string, unknown> {
    return {
      $setField: {
        field: newKey,
        input: { $unsetField: { field: oldKey, input } },
        value: { $getField: { field: oldKey, input } },
      },
    }
  }

  // Filter that matches only documents where the key actually exists.
  static hasKeyFilter(key: string): Record<string, unknown> {
    return {
      $expr: {
        $ne: [
          { $type: { $getField: { field: key, input: '$$ROOT' } } },
          'missing',
        ],
      },
    }
  }

  // `table.fields` / `group.fields` hold ObjectIds, but old docs may have
  // full subdocuments; normalizes both formats into a list of ids.
  static toIdList(raw: unknown): ObjectId[] {
    if (!Array.isArray(raw)) return []

    const ids: ObjectId[] = []

    for (const entry of raw) {
      let candidate = entry
      if (entry && typeof entry === 'object' && '_id' in entry)
        candidate = entry._id

      if (!ObjectId.isValid(String(candidate))) continue
      ids.push(new ObjectId(String(candidate)))
    }

    return ids
  }

  // Loads the fields keeping the order declared in the table/group.
  static async loadFields(
    fieldsCol: Collection,
    raw: unknown,
  ): Promise<Document[]> {
    const ids = MigrateSanitizeFieldSlugs.toIdList(raw)
    if (ids.length === 0) return []

    const docs = await fieldsCol.find({ _id: { $in: ids } }).toArray()
    const byId = new Map(docs.map((doc) => [String(doc._id), doc]))

    const ordered: Document[] = []
    for (const id of ids) {
      const doc = byId.get(String(id))
      if (doc) ordered.push(doc)
    }

    return ordered
  }

  // Decides whether the field needs a rename and picks the new slug, already
  // disambiguated against the slugs in use in the same scope (table or group).
  static planField(
    field: Document,
    used: Set<string>,
    groupSlug: string | null,
  ): Rename | null {
    const slug = field.slug
    if (typeof slug !== 'string' || slug.length === 0) return null
    if (field.native === true) return null
    if (!slugService.getError(slug)) return null

    let name = slug
    if (typeof field.name === 'string' && field.name.length > 0)
      name = field.name

    const newSlug = slugService.unique(name, Array.from(used))
    used.add(newSlug)

    return {
      fieldId: field._id,
      name,
      oldSlug: slug,
      newSlug,
      groupSlug,
      isGroup: field.type === FIELD_TYPE.FIELD_GROUP,
    }
  }

  static async planTable(
    fieldsCol: Collection,
    table: Document,
  ): Promise<Rename[]> {
    const renames: Rename[] = []

    const topFields = await MigrateSanitizeFieldSlugs.loadFields(
      fieldsCol,
      table.fields,
    )
    const usedInTable = new Set<string>()
    for (const field of topFields) {
      if (typeof field.slug === 'string') usedInTable.add(field.slug)
    }

    for (const field of topFields) {
      const rename = MigrateSanitizeFieldSlugs.planField(
        field,
        usedInTable,
        null,
      )
      if (rename) renames.push(rename)
    }

    let groups: Document[] = []
    if (Array.isArray(table.groups)) groups = table.groups

    for (const group of groups) {
      if (typeof group.slug !== 'string') continue

      const groupFields = await MigrateSanitizeFieldSlugs.loadFields(
        fieldsCol,
        group.fields,
      )
      const usedInGroup = new Set<string>()
      for (const field of groupFields) {
        if (typeof field.slug === 'string') usedInGroup.add(field.slug)
      }

      for (const field of groupFields) {
        const rename = MigrateSanitizeFieldSlugs.planField(
          field,
          usedInGroup,
          group.slug,
        )
        if (rename) renames.push(rename)
      }
    }

    return renames
  }

  // Updates the table's order/layout metadata. In-place mutation of `table`
  // so later renames on the same table read the already fixed arrays.
  static async applyTableMetadata(
    tablesCol: Collection,
    table: Document,
    rename: Rename,
  ): Promise<void> {
    const update: Record<string, unknown> = {}

    for (const key of FIELD_ORDER_KEYS) {
      const current = table[key]
      if (!Array.isArray(current)) continue
      if (!current.includes(rename.oldSlug)) continue

      const next = current.map((slug) => {
        if (slug === rename.oldSlug) return rename.newSlug
        return slug
      })

      table[key] = next
      update[key] = next
    }

    if (table.order?.field === rename.oldSlug) {
      table.order.field = rename.newSlug
      update['order.field'] = rename.newSlug
    }

    for (const key of LAYOUT_FIELD_KEYS) {
      if (table.layoutFields?.[key] !== rename.oldSlug) continue
      table.layoutFields[key] = rename.newSlug
      update[`layoutFields.${key}`] = rename.newSlug
    }

    if (Object.keys(update).length === 0) return

    await tablesCol.updateOne({ _id: table._id }, { $set: update })
  }

  // cascade-dropdown plugin configs hold a field slug without pattern
  // validation; best effort so the config is not left pointing to the old slug.
  static async applyCascadeConfigs(
    systemDb: Db,
    tableSlug: unknown,
    rename: Rename,
  ): Promise<void> {
    if (typeof tableSlug !== 'string' || tableSlug.length === 0) return

    const configs = systemDb.collection(CASCADE_COLLECTION)

    await configs.updateMany(
      { targetTableSlug: tableSlug, targetFieldSlug: rename.oldSlug },
      { $set: { targetFieldSlug: rename.newSlug } },
    )

    await configs.updateMany(
      { sourceTableSlug: tableSlug, parentFieldSlug: rename.oldSlug },
      { $set: { parentFieldSlug: rename.newSlug } },
    )

    await configs.updateMany(
      { sourceTableSlug: tableSlug, childFieldSlug: rename.oldSlug },
      { $set: { childFieldSlug: rename.newSlug } },
    )

    await configs.updateMany(
      { sourceTableSlug: tableSlug, 'filters.fieldSlug': rename.oldSlug },
      { $set: { 'filters.$[entry].fieldSlug': rename.newSlug } },
      { arrayFilters: [{ 'entry.fieldSlug': rename.oldSlug }] },
    )
  }

  // Moves the already written values to the new key. Returns how many rows changed.
  static async applyRows(
    dataDb: Db,
    tableSlug: unknown,
    rename: Rename,
  ): Promise<number> {
    if (typeof tableSlug !== 'string' || tableSlug.length === 0) return 0

    const existing = await dataDb.listCollections({ name: tableSlug }).toArray()
    if (existing.length === 0) return 0

    const collection = dataDb.collection(tableSlug)

    if (rename.groupSlug === null) {
      const result = await collection.updateMany(
        MigrateSanitizeFieldSlugs.hasKeyFilter(rename.oldSlug),
        [
          {
            $replaceWith: MigrateSanitizeFieldSlugs.renameKey(
              '$$ROOT',
              rename.oldSlug,
              rename.newSlug,
            ),
          },
        ],
      )
      return result.modifiedCount
    }

    // A field inside a FIELD_GROUP: the key lives in each subdocument of the group
    // array. `$setField` on the whole array because the group slug may also be
    // corrupted at this point (the group rename runs later).
    const result = await collection.updateMany(
      MigrateSanitizeFieldSlugs.hasKeyFilter(rename.groupSlug),
      [
        {
          $replaceWith: {
            $setField: {
              field: rename.groupSlug,
              input: '$$ROOT',
              value: {
                $map: {
                  input: {
                    $ifNull: [
                      {
                        $getField: { field: rename.groupSlug, input: '$$ROOT' },
                      },
                      [],
                    ],
                  },
                  as: 'item',
                  in: MigrateSanitizeFieldSlugs.renameKey(
                    '$$item',
                    rename.oldSlug,
                    rename.newSlug,
                  ),
                },
              },
            },
          },
        },
      ],
    )

    return result.modifiedCount
  }

  static async applyRename(
    systemDb: Db,
    dataDb: Db,
    table: Document,
    rename: Rename,
  ): Promise<number> {
    const fieldsCol = systemDb.collection('fields')
    const tablesCol = systemDb.collection('tables')

    const fieldUpdate: Record<string, unknown> = { slug: rename.newSlug }
    if (rename.isGroup) fieldUpdate['group.slug'] = rename.newSlug
    await fieldsCol.updateOne({ _id: rename.fieldId }, { $set: fieldUpdate })

    await fieldsCol.updateMany(
      { 'relationship.field._id': rename.fieldId },
      { $set: { 'relationship.field.slug': rename.newSlug } },
    )

    if (rename.groupSlug === null) {
      await tablesCol.updateOne({ _id: table._id }, [
        {
          $set: {
            _schema: MigrateSanitizeFieldSlugs.renameKey(
              '$_schema',
              rename.oldSlug,
              rename.newSlug,
            ),
          },
        },
      ])

      await MigrateSanitizeFieldSlugs.applyTableMetadata(
        tablesCol,
        table,
        rename,
      )
    }

    if (rename.groupSlug !== null) {
      await tablesCol.updateOne({ _id: table._id }, [
        {
          $set: {
            groups: {
              $map: {
                input: '$groups',
                as: 'group',
                in: {
                  $cond: [
                    { $eq: ['$$group.slug', rename.groupSlug] },
                    {
                      $mergeObjects: [
                        '$$group',
                        {
                          _schema: MigrateSanitizeFieldSlugs.renameKey(
                            '$$group._schema',
                            rename.oldSlug,
                            rename.newSlug,
                          ),
                        },
                      ],
                    },
                    '$$group',
                  ],
                },
              },
            },
          },
        },
      ])
    }

    if (rename.isGroup) {
      await tablesCol.updateOne(
        { _id: table._id, 'groups.slug': rename.oldSlug },
        { $set: { 'groups.$.slug': rename.newSlug } },
      )
    }

    await MigrateSanitizeFieldSlugs.applyCascadeConfigs(
      systemDb,
      table.slug,
      rename,
    )

    return MigrateSanitizeFieldSlugs.applyRows(dataDb, table.slug, rename)
  }
}

// Only the installation's `dataDb` (not the table environment's `dataDbOf`), as
// the migration always did.
await MigrationRunner.runMigration({
  title: 'Slugs de campo com caracteres especiais',
  marker: 'MIGRATION_FIELD_SLUG_SANITIZE_AT',
  withDataConnection: true,
  dryRun: DRY_RUN,
  async run({ db: systemDb, dataDb: rawDataDb, logger }): Promise<string> {
    // `withDataConnection` ensures the data database.
    if (!rawDataDb) throw new Error('withDataConnection sem database de dados')
    const dataDb = rawDataDb
    const tablesCol = systemDb.collection('tables')
    const fieldsCol = systemDb.collection('fields')
    const tables = await tablesCol.find({}).toArray()

    const stats: Stats = { tables: 0, fields: 0, rows: 0 }

    for (const table of tables) {
      const renames = await MigrateSanitizeFieldSlugs.planTable(
        fieldsCol,
        table,
      )
      if (renames.length === 0) continue

      stats.tables++
      stats.fields += renames.length

      // Inner group fields first: renaming the group changes the key of the
      // array they use as their path.
      const ordered = [
        ...renames.filter((rename) => !rename.isGroup),
        ...renames.filter((rename) => rename.isGroup),
      ]

      for (const rename of ordered) {
        logger.item(
          `${table.slug} › ${rename.name}: "${rename.oldSlug}" para "${rename.newSlug}"`,
        )

        if (DRY_RUN) continue

        stats.rows += await MigrateSanitizeFieldSlugs.applyRename(
          systemDb,
          dataDb,
          table,
          rename,
        )
      }
    }

    if (DRY_RUN) {
      return `simulação: ${stats.fields} campo(s) em ${stats.tables} tabela(s), nada gravado`
    }

    return `${stats.fields} campo(s) em ${stats.tables} tabela(s), ${stats.rows} registro(s) atualizados`
  },
})
