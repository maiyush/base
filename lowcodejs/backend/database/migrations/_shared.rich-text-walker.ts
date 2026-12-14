/**
 * The traversal of everything that holds rich text, so a migration only says **what
 * changes in the value** and does not repeat where it lives.
 *
 * There are four carriers, and the list is not obvious because three of them are not
 * table rows: the row value of a `TEXT_LONG` + `RICH_TEXT` field (at the root and
 * inside `FIELD_GROUP`), the static field's `fields.htmlContent`, the
 * `tables.description` and the custom page's `menus.html`.
 *
 * The transform returns `null` when there is nothing to change. That is what keeps the
 * document out of the `bulkWrite`: rewriting identical content would only spend
 * oplog, and makes the migration look like it touched what it did not.
 */

import { FIELD_FORMAT, FIELD_TYPE } from '@lowcodejs/shared'
import type { Field, GroupConfiguration } from '@lowcodejs/shared'
import type { Db, ObjectId } from 'mongodb'

import type { TaskLogger } from '../runners/task-logger'

const RICH_TEXT_TYPE = 'TEXT_LONG'
const RICH_TEXT_FORMAT = 'RICH_TEXT'

/** `bulkWrite` batch, the same as the other migrations that sweep rows. */
const BATCH_SIZE = 500

/** `null` when the value is already as it should be. */
export type RichTextTransform = (value: string) => string | null

export type RichTextWalkResult = {
  rows: number
  fields: number
  tables: number
  menus: number
}

type FieldDocument = {
  _id: ObjectId
  slug: string
  htmlContent?: string | null
}

type GroupDocument = {
  slug?: string
  fields?: ObjectId[]
}

type TableDocument = {
  _id: ObjectId
  workspace?: ObjectId | null
  slug?: string
  description?: string | null
  fields?: ObjectId[]
  groups?: GroupDocument[]
}

/** A table group and the rich text slugs inside it. */
type RichGroup = { slug: string; fields: string[] }

/** The rich text slugs of a row: at the root and inside each group. */
export type RichRowPlan = { root: string[]; groups: RichGroup[] }

type BulkOperation = {
  updateOne: {
    filter: { _id: ObjectId }
    update: { $set: Record<string, unknown> }
  }
}

export class RichTextWalker {
  /** The transform applied to a value that may not even be a string. */
  static apply(transform: RichTextTransform, value: unknown): string | null {
    if (typeof value !== 'string' || value.length === 0) return null
    return transform(value)
  }

  /** A table's rich text slugs, at the root and inside each group. */
  static collectRichSlugs(
    table: TableDocument,
    slugById: ReadonlyMap<string, string>,
  ): { root: string[]; groups: RichGroup[] } {
    const root: string[] = []
    for (const id of table.fields ?? []) {
      const slug = slugById.get(String(id))
      if (slug) root.push(slug)
    }

    const groups: RichGroup[] = []
    for (const group of table.groups ?? []) {
      if (!group.slug) continue
      const fields: string[] = []
      for (const id of group.fields ?? []) {
        const slug = slugById.get(String(id))
        if (slug) fields.push(slug)
      }
      if (fields.length > 0) groups.push({ slug: group.slug, fields })
    }

    // A group slug never lands in `root`: `slugById` only has TEXT_LONG with
    // format RICH_TEXT, and a group is FIELD_GROUP.
    return { root, groups }
  }

  /** One data collection; returns how many rows changed. */
  static async walkRows(
    dataDb: Db,
    collectionSlug: string,
    root: readonly string[],
    groups: readonly RichGroup[],
    transform: RichTextTransform,
    filter: Record<string, unknown> | null,
  ): Promise<number> {
    const collection = dataDb.collection(collectionSlug)

    let query: Record<string, unknown> = {}
    if (filter) {
      const or: Array<Record<string, unknown>> = [
        ...root.map((slug) => ({ [slug]: filter })),
        ...groups.flatMap((group) =>
          group.fields.map((slug) => ({ [`${group.slug}.${slug}`]: filter })),
        ),
      ]
      if (or.length === 0) return 0
      query = { $or: or }
    }

    const cursor = collection.find(query)
    let operations: BulkOperation[] = []
    let updated = 0

    async function flush(): Promise<void> {
      if (operations.length === 0) return
      await collection.bulkWrite(operations)
      updated += operations.length
      operations = []
    }

    for await (const document of cursor) {
      const set: Record<string, unknown> = {}

      for (const slug of root) {
        const next = RichTextWalker.apply(transform, document[slug])
        if (next !== null) set[slug] = next
      }

      for (const group of groups) {
        const items: unknown = document[group.slug]
        if (!Array.isArray(items)) continue
        const list: unknown[] = items
        list.forEach((item, index) => {
          if (typeof item !== 'object' || item === null) return
          const entry: Record<string, unknown> = { ...item }
          for (const slug of group.fields) {
            const next = RichTextWalker.apply(transform, entry[slug])
            if (next !== null) set[`${group.slug}.${index}.${slug}`] = next
          }
        })
      }

      if (Object.keys(set).length === 0) continue

      operations.push({
        updateOne: { filter: { _id: document._id }, update: { $set: set } },
      })
      if (operations.length >= BATCH_SIZE) await flush()
    }

    await flush()
    return updated
  }

  /**
   * Applies the transform to every rich text of the installation.
   *
   * `filter` is a Mongo predicate (`{ $regex: ... }`) used so the database
   * discards up front what does not matter. It is only an optimization: passing `null` brings
   * everything and leaves the decision to the transform, which is what serves when the reach
   * does not fit in a regex.
   */
  static async walkRichText(options: {
    db: Db
    dataDb: Db | null
    /** The table's data database through its workspace (see `MigrationContext`). */
    dataDbOf?: (table: { workspace?: unknown }) => Promise<Db | null>
    logger: TaskLogger
    transform: RichTextTransform
    filter?: Record<string, unknown> | null
  }): Promise<RichTextWalkResult> {
    const { db, logger, transform } = options
    const dataDbOf =
      options.dataDbOf ??
      ((): Promise<Db | null> => Promise.resolve(options.dataDb))
    const filter = options.filter ?? null

    const fields = db.collection<FieldDocument>('fields')
    const tables = db.collection<TableDocument>('tables')

    const rich = await fields
      .find(
        { type: RICH_TEXT_TYPE, format: RICH_TEXT_FORMAT },
        { projection: { slug: 1 } },
      )
      .toArray()

    const slugById = new Map(
      rich.map((field) => [String(field._id), field.slug]),
    )
    logger.item(`${slugById.size} campo(s) de texto rico`)

    const result: RichTextWalkResult = {
      rows: 0,
      fields: 0,
      tables: 0,
      menus: 0,
    }

    Object.assign(
      result,
      await RichTextWalker.walkDocuments(db, transform, filter),
    )

    // The rows of each table, straight on the Mongo data database.
    for (const table of await tables.find({}).toArray()) {
      const dataDb = await dataDbOf(table)
      if (!dataDb) continue
      if (typeof table.slug !== 'string' || table.slug.length === 0) continue

      const { root, groups } = RichTextWalker.collectRichSlugs(table, slugById)
      if (root.length === 0 && groups.length === 0) continue

      const exists = await dataDb
        .listCollections({ name: table.slug })
        .hasNext()
      if (!exists) continue

      const changed = await RichTextWalker.walkRows(
        dataDb,
        table.slug,
        root,
        groups,
        transform,
        filter,
      )
      if (changed > 0) logger.item(`${table.slug}: ${changed} linha(s)`)
      result.rows += changed
    }

    return result
  }

  /**
   * The three carriers outside the rows, all in the system database:
   * `fields.htmlContent`, `tables.description` and `menus.html`.
   */
  static async walkDocuments(
    db: Db,
    transform: RichTextTransform,
    filter: Record<string, unknown> | null,
  ): Promise<Omit<RichTextWalkResult, 'rows'>> {
    const fields = db.collection<FieldDocument>('fields')
    const tables = db.collection<TableDocument>('tables')
    const menus = db.collection('menus')
    const result = { fields: 0, tables: 0, menus: 0 }

    // `fields.htmlContent` -- static content, lives in the field itself.
    let htmlQuery: Record<string, unknown> = { htmlContent: { $ne: null } }
    if (filter) htmlQuery = { htmlContent: filter }
    for (const field of await fields.find(htmlQuery).toArray()) {
      const next = RichTextWalker.apply(transform, field.htmlContent)
      if (next === null) continue
      await fields.updateOne(
        { _id: field._id },
        { $set: { htmlContent: next } },
      )
      result.fields++
    }

    // `tables.description`.
    for (const table of await tables.find({}).toArray()) {
      const next = RichTextWalker.apply(transform, table.description)
      if (next === null) continue
      await tables.updateOne(
        { _id: table._id },
        { $set: { description: next } },
      )
      result.tables++
    }

    // `menus.html` -- the custom page.
    let menuQuery: Record<string, unknown> = { html: { $ne: null } }
    if (filter) menuQuery = { html: filter }
    for (const menu of await menus.find(menuQuery).toArray()) {
      const next = RichTextWalker.apply(transform, menu.html)
      if (next === null) continue
      await menus.updateOne({ _id: menu._id }, { $set: { html: next } })
      result.menus++
    }

    return result
  }

  /**
   * A table's rich text slugs for a row read through the `RowRepository`
   * (both data drivers): the root fields, and per `FIELD_GROUP` field the
   * rich fields of its group. Empty means the table stays out.
   */
  static rowPlan(table: {
    readonly fields: ReadonlyArray<Field>
    readonly groups?: ReadonlyArray<GroupConfiguration>
  }): RichRowPlan {
    const groups: RichGroup[] = []
    for (const field of table.fields) {
      if (field.type !== FIELD_TYPE.FIELD_GROUP) continue
      const config = (table.groups ?? []).find(
        (group) => group.slug === field.group?.slug,
      )
      if (!config) continue
      const fields = RichTextWalker.richSlugs(config.fields)
      if (fields.length > 0) groups.push({ slug: field.slug, fields })
    }
    return { root: RichTextWalker.richSlugs(table.fields), groups }
  }

  /** The row's `$set`, or `null` when nothing changes (stays out of the write). */
  static rewriteRow(
    row: Readonly<Record<string, unknown>>,
    plan: RichRowPlan,
    transform: RichTextTransform,
  ): Record<string, unknown> | null {
    const set: Record<string, unknown> = {}
    for (const slug of plan.root) {
      const next = RichTextWalker.apply(transform, row[slug])
      if (next !== null) set[slug] = next
    }
    for (const entry of plan.groups) {
      const items: unknown = row[entry.slug]
      if (!Array.isArray(items)) continue
      let changed = false
      const list: unknown[] = items
      const next = list.map((item) => {
        if (typeof item !== 'object' || item === null) return item
        const copy: Record<string, unknown> = { ...item }
        for (const slug of entry.fields) {
          const value = RichTextWalker.apply(transform, copy[slug])
          if (value === null) continue
          copy[slug] = value
          changed = true
        }
        return copy
      })
      if (changed) set[entry.slug] = next
    }
    if (Object.keys(set).length === 0) return null
    return set
  }

  private static richSlugs(fields: ReadonlyArray<Field>): string[] {
    return fields
      .filter(
        (field) =>
          field.type === FIELD_TYPE.TEXT_LONG &&
          field.format === FIELD_FORMAT.RICH_TEXT,
      )
      .map((field) => field.slug)
  }
}
