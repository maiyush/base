import type { EmbeddedSchema, Schema, TableSchema } from '@lowcodejs/shared'
import { ObjectId, type Document, type WithId } from 'mongodb'

import type { AnyModelDefinition, FieldSpec } from '#core/define-model'
import { ModelCast } from '#repositories/shared/model-cast'
import { ObjectIds } from '#repositories/shared/object-id'
import type { RowCollection } from '#repositories/shared/row-collection'

/** A user script (`beforeSave`/`afterSave`) around a write. */
export type RowSaveHook = (input: {
  doc: Document
  isNew: boolean
}) => Promise<void>

/**
 * The table scripts a write runs. Whoever writes receives them from
 * `ScriptExecutionContract.rowHooks` and passes them: running a script is service
 * I/O, and the repository only calls what it received.
 */
export type RowHooks = {
  beforeSave?: RowSaveHook
  afterSave?: RowSaveHook
}

const KIND_BY_SCHEMA_TYPE: Readonly<Record<Schema['type'], FieldSpec['kind']>> =
  {
    String: 'string',
    Number: 'number',
    Date: 'date',
    Boolean: 'boolean',
    ObjectId: 'objectId',
  }

/** The paths every record has, regardless of `_schema`. */
export const ROW_NATIVE_SPECS: Readonly<Record<string, FieldSpec>> = {
  // Native record slug (friendly sharing link).
  sharedRowSlug: { kind: 'string', default: null },
  // Owner and last editor: without them the OWN enforcement never matches.
  creator: { kind: 'objectId', ref: 'User', default: null },
  updater: { kind: 'objectId', ref: 'User', default: null },
  // Auto-save draft. It is not in `_schema` (not a native field of the
  // table), and without the path `strict` would discard it — as the
  // Mongoose schema discarded it, silently.
  draftAt: { kind: 'date', default: null },
  // Origin of a record brought by the installation import: which
  // connection, which collection and which id there. It is the key of the idempotent upsert
  // (`ensureSourceIndex`); declared here so `strict` does not discard it.
  _source: {
    kind: 'object',
    fields: {
      connectionId: { kind: 'string' },
      collection: { kind: 'string' },
      sourceId: { kind: 'string' },
    },
  },
}

export type RowStoreInput = {
  /** `table._id`: the former model name, and the cache key. */
  readonly id: string
  /** `table.slug`: a collection. */
  readonly slug: string
  readonly fields: Record<string, FieldSpec>
}

export type SaveOptions = {
  /**
   * The table scripts (`ScriptExecutionContract.rowHooks`), or `null` to
   * write without them. Required: the writer decides, it is not silently inherited.
   */
  hooks: RowHooks | null
  /** The paths that changed (besides what `beforeSave` touches). Only on `save()`. */
  paths?: string[]
  /** `false`: does not run `afterSave`; the caller fires it with `afterSave()`. */
  afterSave?: boolean
  /**
   * `false`: does not run `beforeSave`. For whoever already ran the script on their
   * own (the route create runs and logs without blocking); running it again here
   * executed the script twice per creation and blocked the creation on the error
   * the route lets through.
   */
  beforeSave?: boolean
}

/**
 * The store of a low-code table, built at runtime by `RowRepository`. The shape comes from the table `_schema`
 * (the same blob import/export reads), translated to `FieldSpec`.
 *
 * It is **abstract**: what is common to both databases lives here (the shape, the script
 * hooks, `insert`/`save`, `hasPath`), and each driver delivers the
 * `collection()` — the `mongodb` `ScopedCollection` on Mongo, the translator
 * to SQL on Postgres (`row-store-postgres.base.ts`). The table
 * is not scoped by field: isolation between environments is by **database**
 * (or schema, on Postgres), chosen by the current plan.
 *
 * `insert` and `save` are the two points where the user scripts
 * (`beforeSave`/`afterSave`) ran in the Mongoose `save` hooks. Here
 * they are explicit calls, with the true `isNew` — Mongoose reset
 * `isNew` before `post('save')`, so `afterSave` always saw
 * `editar_registro`.
 */
export abstract class RowStore {
  readonly id: string
  readonly slug: string
  readonly fields: Record<string, FieldSpec>
  readonly definition: AnyModelDefinition

  protected constructor(input: RowStoreInput) {
    this.id = input.id
    this.slug = input.slug
    this.fields = { ...ROW_NATIVE_SPECS, ...input.fields }
    this.definition = {
      name: input.id,
      collection: input.slug,
      scoped: false,
      softDelete: false,
      strict: true,
      // The edited group item is stamped by RowService; the other
      // items of the rewritten array keep their own `updatedAt`.
      touchSubdocuments: false,
      fields: this.fields,
      indexes: [{ keys: { sharedRowSlug: 1 } }],
    }
  }

  /** The collection, with cast, defaults and timestamps — the installation driver's. */
  abstract collection(): RowCollection

  /**
   * Does the path exist in the compiled schema? The ref tree comes from the live
   * `Field`s and the schema comes from the `_schema` blob: they are two sources, and whoever writes
   * `_schema` from an outdated list leaves a field without a path.
   */
  hasPath(path: string): boolean {
    const [head, ...rest] = path.split('.')
    if (head === undefined) return false
    let spec: FieldSpec | undefined = this.fields[head]
    for (const segment of rest) {
      if (!spec) return false
      let inner: FieldSpec = spec
      while (inner.kind === 'array' && inner.of) inner = inner.of
      spec = inner.fields?.[segment]
    }
    return spec !== undefined
  }

  /**
   * The former `model.create(data)`: defaults, cast, timestamps, `beforeSave`
   * with `isNew: true`, the insert, and `afterSave` on the stored document.
   */
  async insert(
    data: Document,
    options: SaveOptions,
  ): Promise<WithId<Document>> {
    // The `_id` is born before the script, as in the new Mongoose document.
    const rows = this.collection()
    const doc: WithId<Document> = {
      _id: new ObjectId(),
      ...rows.prepare(data),
    }
    const beforeSave = options.hooks?.beforeSave
    if (beforeSave && options.beforeSave !== false)
      await beforeSave({ doc, isNew: true })
    // The collection `insertOne` reapplies `strict` and cast to what the script touched.
    const { insertedId } = await rows.insertOne(doc)
    const saved: WithId<Document> = {
      ...rows.prepare(doc),
      _id: insertedId,
    }
    if (options.afterSave !== false)
      await this.afterSave(saved, true, options.hooks)
    return saved
  }

  /**
   * The `afterSave` script, separately: whoever writes inside a transaction calls it
   * after the commit — e-mail and notification the script fires do not come back
   * with a ROLLBACK, and in Mongoose (without a transaction) the hook only ran with the
   * row actually stored.
   */
  async afterSave(
    doc: WithId<Document>,
    isNew: boolean,
    hooks: RowHooks | null,
  ): Promise<void> {
    const afterSave = hooks?.afterSave
    if (afterSave) await afterSave({ doc, isNew })
  }

  /**
   * The former `row.save()` on a read document: `beforeSave` with `isNew:
   * false`, a `$set` **of only what changed**, and `afterSave`. Whoever edits a
   * group item comes through here, because the whole array changes.
   *
   * Only the modified paths, like the Mongoose `save()` (which stored the
   * paths marked as modified, not the document): rewriting the whole read row
   * was a lost update — whoever saved a group item sent back to the
   * database the old `titulo` over the edit another user had just
   * made, and on Postgres deleted and reinserted the child table of every group.
   * What changed is what `paths` declares plus what the `beforeSave` script
   * touched (compared with the document as it came).
   *
   * `$set`, not `replaceOne`: an old row carries a key today's shape
   * does not declare (`_source` of the installation import, a removed field);
   * the rest of the document stays as is.
   */
  async save(
    doc: WithId<Document>,
    options: SaveOptions,
  ): Promise<WithId<Document>> {
    const { _id, ...rest } = doc
    const next: Document = ModelCast.castDocument(this.fields, { ...rest })
    const before = RowStore.snapshot(next)
    const beforeSave = options.hooks?.beforeSave
    if (beforeSave) await beforeSave({ doc: next, isNew: false })
    // The script may have written an id as text in a ref field (or a key the
    // shape does not declare): cast and `strict` again, through the collection — and the
    // validation of the whole document, as `save()` validated.
    const rows = this.collection()
    const stored = rows.prepareReplacement(next)

    const changed: Document = {}
    for (const [key, value] of Object.entries<unknown>(stored)) {
      if (key === '_id' || key === 'createdAt') continue
      const declared = options.paths?.includes(key) === true
      if (declared || RowStore.snapshotOf(value) !== before[key])
        changed[key] = value
    }
    // A requested path the script nulled (`delete doc.x`): goes as `null`.
    for (const key of options.paths ?? []) {
      if (!(key in changed) && !(key in stored)) changed[key] = null
    }

    // The document as it ended up: the writable part (`strict` + cast, what the script
    // touched included) with `_id` and `createdAt` of the read one — `updatedAt` only
    // advances when something actually went to the database.
    const saved: WithId<Document> = { ...stored, _id }
    if (Object.keys(changed).length > 0) {
      await rows.updateOne({ _id }, { $set: changed })
      saved.updatedAt = new Date()
    }
    if (options.afterSave !== false)
      await this.afterSave(saved, false, options.hooks)
    return saved
  }

  /** A document ready to be written without going through the scripts. */
  prepare(data: Document): Document {
    return this.collection().prepare(data)
  }

  /** `_id` of a read record, as text. */
  static idOf(doc: { _id: ObjectId | string }): string {
    return ObjectIds.idOf(doc)
  }

  private static specOf(schema: Schema): FieldSpec {
    const spec: FieldSpec = { kind: KIND_BY_SCHEMA_TYPE[schema.type] }
    if (schema.ref) spec.ref = schema.ref
    if (schema.default !== undefined) spec.default = schema.default
    // The `_schema` `required` is the field's, and Mongoose checked it on
    // `create()`/`save()` — it is what `TableSchemas.draft()` relaxes for the
    // auto-save. Without copying it here the row validator never saw it, and a
    // write outside the payload (a script that nulls the field, raw insert from the
    // tools) stored without the required one.
    if (schema.required === true) spec.required = true
    return spec
  }

  private static isEmbedded(
    value: Schema | EmbeddedSchema,
  ): value is EmbeddedSchema {
    return value.type === 'Embedded'
  }

  /**
   * `_schema` -> `FieldSpec` per path. A list of primitives is born `[]` and so is a
   * group list, as Mongoose did; the group item is a
   * subdocument with its own `_id` and timestamps.
   */
  static rowFieldSpecs(schema: TableSchema): Record<string, FieldSpec> {
    const specs: Record<string, FieldSpec> = {}
    for (const [path, value] of Object.entries(schema)) {
      if (path === '_id' || path === 'createdAt' || path === 'updatedAt')
        continue
      if (!Array.isArray(value)) {
        specs[path] = RowStore.specOf(value)
        continue
      }
      const [item] = value
      if (!item) continue
      if (RowStore.isEmbedded(item)) {
        specs[path] = {
          kind: 'array',
          default: (): unknown[] => [],
          of: {
            kind: 'subdocument',
            withId: true,
            timestamps: true,
            fields: RowStore.rowFieldSpecs(item.schema ?? {}),
          },
        }
        continue
      }
      specs[path] = {
        kind: 'array',
        default: (): unknown[] => [],
        of: RowStore.specOf(item),
      }
    }
    return specs
  }

  /**
   * The comparable shape of a read/written value: `ObjectId` becomes hex and `Date`
   * becomes ISO through each one's `toJSON`, and an `undefined` key disappears — that is how
   * `save()` knows what the `beforeSave` script touched.
   */
  private static snapshotOf(value: unknown): string | undefined {
    return JSON.stringify(value)
  }

  private static snapshot(doc: Document): Record<string, string | undefined> {
    const out: Record<string, string | undefined> = {}
    for (const [key, value] of Object.entries(doc))
      out[key] = RowStore.snapshotOf(value)
    return out
  }
}
