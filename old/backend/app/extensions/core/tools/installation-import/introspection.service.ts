import { FIELD_TYPE } from '@lowcodejs/shared'
import type { QueryValue } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { ObjectIds } from '#repositories/shared/object-id'

import { isOptionFieldType } from './_shared.source'
import { IntrospectionContract } from './introspection.contract'
import type {
  SourceDescriptor,
  SourceField,
  SourceFieldOption,
  SourceFieldSample,
  SourceFieldUnsupported,
  SourceTable,
  SourceTableSummary,
} from './ir.types'
import type { SourceDocument, SourceHandle } from './source-reader.contract'
import { SourceReaderContract } from './source-reader.contract'

const TABLES_COLLECTION = 'tables'
const FIELDS_COLLECTION = 'fields'

/**
 * Why each type cannot be imported in this version. An explicit table, and
 * not an `if` chain: the reason shows up in the UI and becomes the `error` state of the
 * compatibility matrix. A type missing here is importable.
 */
const UNSUPPORTED_BY_FIELD_TYPE: Record<string, SourceFieldUnsupported> = {
  // Three distinct storages (FK on the row, reverse by query, pivot in
  // `relationship-links`) plus a reference that may be broken.
  //
  // TODO(out-of-scope): to import, it would be necessary to decide the storage at the
  // target, remap the ids between the two installations with the job's
  // `oldId -> newId` map, and choose what to do with a reference that
  // points to a record that did not come.
  [FIELD_TYPE.RELATIONSHIP]: 'RELATIONSHIP_OUT_OF_SCOPE',
  // Points to `storage` documents, and the binary lives elsewhere.
  //
  // TODO(out-of-scope): to import, it would be necessary to read the binary from the
  // source's storage (its filesystem or S3, which this process does not reach), rewrite
  // it in the target's storage and create the matching `storage` document.
  [FIELD_TYPE.FILE]: 'FILE_OUT_OF_SCOPE',
  // An embedded subdocument with its own schema.
  //
  // TODO(out-of-scope): to import, the mapping screen would have to model
  // field-by-field pairing **inside** the subdocument.
  [FIELD_TYPE.FIELD_GROUP]: 'FIELD_GROUP_OUT_OF_SCOPE',
  // It generates no path in the document; the content lives in `field.htmlContent`.
  [FIELD_TYPE.HTML_CONTENT]: 'DISPLAY_ONLY',
}

@Service()
export default class MongoIntrospectionService implements IntrospectionContract {
  constructor(private readonly reader: SourceReaderContract) {}

  /**
   * The node of the source document that can be indexed by key. `QueryValue` is the
   * grammar of what the driver delivers, and it fits `Date`, `RegExp` and the
   * raw ObjectId -- none of them is read by an arbitrary key.
   */
  private asNode(
    value: QueryValue | undefined,
  ): { [key: string]: QueryValue } | null {
    if (typeof value !== 'object' || value === null) return null
    if (Array.isArray(value)) return null
    if (value instanceof Date || value instanceof RegExp) return null
    if ('toHexString' in value) return null
    return value
  }

  private readString(value: QueryValue | undefined): string | null {
    if (typeof value === 'string') return value
    if (typeof value === 'number') return String(value)
    if (typeof value === 'boolean') return String(value)
    if (value instanceof Date) return value.toString()
    // List, object and regex are not field text: they stay out, instead of
    // becoming `[object Object]`.
    return ObjectIds.idOfOrNull(value)
  }

  private readBoolean(value: QueryValue | undefined): boolean {
    return value === true
  }

  /**
   * Flattens the CATEGORY tree: the record keeps the id of any node, child
   * or not, so all of them must enter the value map.
   */
  private flattenOptions(
    raw: QueryValue | undefined,
    accumulator: SourceFieldOption[],
  ): void {
    if (!Array.isArray(raw)) return

    for (const entry of raw) {
      const option = this.asNode(entry)
      if (!option) continue
      const id = this.readString(option.id)
      const label = this.readString(option.label)

      if (id) accumulator.push({ id, label: label ?? id })

      this.flattenOptions(option.children, accumulator)
    }
  }

  private normalizeField(raw: SourceDocument): SourceField {
    const type = this.readString(raw.type) ?? FIELD_TYPE.TEXT_SHORT
    const slug = this.readString(raw.slug) ?? ''
    const native = this.readBoolean(raw.native)

    let options: SourceFieldOption[] | null = null
    if (isOptionFieldType(type)) {
      const accumulator: SourceFieldOption[] = []
      this.flattenOptions(raw.dropdown, accumulator)
      this.flattenOptions(raw.category, accumulator)
      options = accumulator
    }

    // A native field belongs to the platform: the target already has its own, created along with the
    // table. Importing over it would overwrite the target's authorship and dates.
    let unsupported = UNSUPPORTED_BY_FIELD_TYPE[type] ?? null
    if (!unsupported && native) unsupported = 'NATIVE_FIELD'

    return {
      id: this.readString(raw._id) ?? '',
      name: this.readString(raw.name) ?? slug,
      slug,
      type,
      format: this.readString(raw.format),
      multiple: this.readBoolean(raw.multiple),
      required: this.readBoolean(raw.required),
      native,
      options,
      relationTargetSlug: this.readRelationTarget(raw),
      unsupported,
    }
  }

  /**
   * Reads a key from a node of the source document. `QueryValue` is the grammar
   * of what the Mongo driver delivers -- closed, and without the `Reflect.get` that
   * silently returned `any`.
   */
  private readKey(
    value: QueryValue | undefined,
    key: string,
  ): QueryValue | undefined {
    const node = this.asNode(value)
    if (!node) return undefined
    if (!(key in node)) return undefined
    return node[key]
  }

  /**
   * Target of the relation, both in the old format and in the new one; both keep
   * `relationship.table.slug`, and that is all the topological sort needs.
   */
  private readRelationTarget(raw: SourceDocument): string | null {
    const table = this.readKey(raw.relationship, 'table')
    const slug = this.readKey(table, 'slug')

    if (slug === undefined) return null
    return this.readString(slug)
  }

  /**
   * Reads the fields of a table preserving the order of `table.fields`, which is the
   * order the user sees at the source, and the mapping screen respects.
   */
  private async readFields(
    handle: SourceHandle,
    table: SourceDocument,
  ): Promise<SourceField[]> {
    const references = table.fields
    if (!Array.isArray(references)) return []
    if (references.length === 0) return []

    const documents = await handle.find(FIELDS_COLLECTION, {
      _id: { $in: references },
    })

    const byId = new Map<string, SourceField>()
    for (const document of documents) {
      const field = this.normalizeField(document)
      if (field.id) byId.set(field.id, field)
    }

    const ordered: SourceField[] = []
    for (const reference of references) {
      const field = byId.get(ObjectIds.idOfOrNull(reference) ?? '')
      if (field) ordered.push(field)
    }

    return ordered
  }

  private async countRows(
    t: Translate,
    source: SourceDescriptor,
    collection: string,
  ): Promise<number> {
    try {
      const data = await this.reader.openData(t, source)
      return await data.countDocuments(collection)
    } catch {
      // A table whose collection was never created: zero, not an error.
      return 0
    }
  }

  async listTables(
    t: Translate,
    source: SourceDescriptor,
  ): Promise<SourceTableSummary[]> {
    const handle = await this.reader.open(t, source.url, source.systemDatabase)

    const tables = await handle.find(
      TABLES_COLLECTION,
      { trashed: { $ne: true } },
      { sort: { name: 1 } },
    )

    const summaries: SourceTableSummary[] = []

    for (const table of tables) {
      const slug = this.readString(table.slug) ?? ''
      if (!slug) continue

      let fieldCount = 0
      if (Array.isArray(table.fields)) fieldCount = table.fields.length

      summaries.push({
        id: this.readString(table._id) ?? '',
        name: this.readString(table.name) ?? slug,
        slug,
        description: this.readString(table.description),
        // On the platform the collection name is the literal slug, without a prefix nor
        // pluralization: it is the collection of the table's `RowStore`.
        collection: slug,
        fieldCount,
        rowCount: await this.countRows(t, source, slug),
      })
    }

    return summaries
  }

  /**
   * Sample of real values from the first records. It is what lets the
   * user decide the pairing by looking at data, and not only at field names.
   */
  private async readSamples(
    t: Translate,
    source: SourceDescriptor,
    collection: string,
    fields: SourceField[],
    sampleSize: number,
  ): Promise<SourceFieldSample[]> {
    if (sampleSize <= 0) return []

    let rows: SourceDocument[] = []

    try {
      const data = await this.reader.openData(t, source)
      rows = await data.find(collection, {}, { limit: sampleSize })
    } catch {
      return []
    }

    return fields.map((field) => ({
      slug: field.slug,
      values: rows.map((row) => row[field.slug] ?? null),
    }))
  }

  async describeTable(
    t: Translate,
    source: SourceDescriptor,
    tableId: string,
    sampleSize: number,
  ): Promise<SourceTable | null> {
    const handle = await this.reader.open(t, source.url, source.systemDatabase)

    // Accepts slug or id. The native driver does not cast a string to ObjectId
    // as Mongoose does; without converting here, the lookup by id would never match.
    const filters: SourceDocument[] = [{ slug: tableId }]
    if (ObjectIds.isObjectId(tableId)) {
      filters.push({ _id: ObjectIds.toObjectId(tableId) })
    }

    const table = await handle.findOne(TABLES_COLLECTION, { $or: filters })

    if (!table) return null

    const slug = this.readString(table.slug) ?? ''
    const fields = await this.readFields(handle, table)

    return {
      id: this.readString(table._id) ?? '',
      name: this.readString(table.name) ?? slug,
      slug,
      description: this.readString(table.description),
      collection: slug,
      fieldCount: fields.length,
      rowCount: await this.countRows(t, source, slug),
      fields,
      samples: await this.readSamples(t, source, slug, fields, sampleSize),
    }
  }
}
