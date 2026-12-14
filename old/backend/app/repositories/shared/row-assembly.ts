import { ROW_FIELD_ARITY } from '@lowcodejs/shared'
import type { Field, Row, SerializedDocument } from '@lowcodejs/shared'
import type { Document, WithId } from 'mongodb'

import { logger } from '#core/logger'
import type { RowTable } from '#repositories/row/row.repository'
import { ModelCast } from '#repositories/shared/model-cast'
import { ModelEntity } from '#repositories/shared/model-entity'
import { ObjectIds } from '#repositories/shared/object-id'
import type { RefNode } from '#repositories/shared/ref-loader'
import { RefLoader } from '#repositories/shared/ref-loader'
import type { RowLinks } from '#repositories/shared/row-links'
import type { RowRefTree } from '#repositories/shared/row-ref-tree'
import type { RowStore } from '#repositories/shared/row-store'

/**
 * The raw driver document, with `ObjectId` in the ids, before the
 * `ModelEntity.toEntity` that brings it into the typed vocabulary.
 */
type RowDocument = WithId<Document>

/**
 * The assembled API row: the links (`RowLinks`), the refs (`RowRefTree` +
 * `RefLoader`), the `_schema` defaults and the list shape of list
 * fields. `RowRepository` mechanism, between the raw read and the response.
 */
export class RowAssembly {
  constructor(
    private readonly links: RowLinks,
    private readonly refTree: RowRefTree,
    /** The process schema epoch (`RowStores.schemaEpoch`). */
    private readonly epoch: () => number,
  ) {}

  // Ref tree cache per table. The tree depends ONLY on the schema
  // (fields/groups + relations), not on the request or the data, but it was rebuilt
  // on EVERY read/write (table fetch + recursive build per related
  // table): the dominant cost of listings and updates.
  //
  // Invalidation (same idea as storeCache):
  //  - the root table `updatedAt` covers editing a field/group of the table itself;
  //  - `schemaEpoch()` covers a change in a RELATED table, which does not bump the
  //    root updatedAt but recompiles its store in this process;
  //  - the TTL stays only as a safety net for multi-instance deploys, where the
  //    epoch of one process does not see the change made in another.
  private static readonly refTreeCache = new Map<
    string,
    { version: string; tree: RefNode[]; expiresAt: number }
  >()
  private static readonly REF_TREE_TTL_MS = 300_000
  /**
   * Entry cap. The key includes the requested subset of fields
   * (`?fields=`), so the client chose how many entries to create: without a cap,
   * the static `Map` grew with each combination until the process ended.
   */
  private static readonly REF_TREE_CACHE_MAX = 500

  // Native row paths the UI always needs, regardless of the fields
  // requested in the projection (draft badge, trash, audit and the id itself).
  private static readonly NATIVE_PROJECTION_PATHS: ReadonlyArray<string> = [
    '_id',
    'status',
    'draftAt',
    'trashedAt',
    'createdAt',
    'updatedAt',
    'sharedRowSlug',
  ]

  private refTreeSignature(table: RowTable): string {
    const epoch = this.epoch()
    if (table.updatedAt) return `e:${epoch}|t:${String(table.updatedAt)}`
    // Without `updatedAt` only the table shape remains. A count does not tell a rename
    // of a field (same total, another slug), so the signature carries the slugs.
    const fields = (table.fields ?? []).map((field) => field.slug).join(',')
    const groups = (table.groups ?? []).map((group) => group.slug).join(',')
    return `e:${epoch}|f:${fields}|g:${groups}`
  }

  projectionFor(fields: Field[]): Document {
    const projection: Document = {}
    for (const path of RowAssembly.NATIVE_PROJECTION_PATHS) projection[path] = 1
    for (const field of fields) projection[field.slug] = 1
    return projection
  }

  private async buildRefTree(
    table: RowTable,
    fields: Field[] | undefined,
  ): Promise<RefNode[]> {
    const rootId = table._id?.toString()
    let ancestors: Set<string> | undefined
    if (rootId) ancestors = new Set([rootId])
    return this.refTree.build(fields, table.groups, undefined, ancestors)
  }

  /**
   * Discards the paths the compiled store does not have. The tree comes from the live
   * `Field`s and the schema comes from the Table `_schema` blob: they are two sources of truth,
   * and whoever overwrites `_schema` from an outdated field list
   * (table import, relationship `syncConfig`) leaves a field in `fields`
   * without a path in the schema.
   */
  private pruneRefTree(
    slug: string,
    store: RowStore,
    tree: RefNode[],
  ): RefNode[] {
    const missing = tree.filter((node) => !store.hasPath(node.path))
    if (missing.length === 0) return tree

    logger.warn(
      `[row.repository > refs] slug=${slug} paths fora do schema, ignorados: ` +
        missing.map((node) => node.path).join(', '),
    )

    return tree.filter((node) => store.hasPath(node.path))
  }

  /**
   * The table ref tree, memoized. `fields` builds the tree of a
   * SUBSET of the fields (listing projection); each subset has its
   * own cache entry.
   */
  async refTreeOf(
    table: RowTable,
    store: RowStore,
    fields?: Field[],
  ): Promise<RefNode[]> {
    const selected = fields ?? table.fields
    const rootId = table._id?.toString()
    // Without `_id` there is no compiled store to compare (nor cache); returns raw.
    if (!rootId) return this.buildRefTree(table, selected)

    let cacheKey = rootId
    if (fields) {
      const slugs = fields
        .map((field) => field.slug)
        .sort()
        .join(',')
      cacheKey = `${rootId}#${slugs}`
    }

    const version = this.refTreeSignature(table)
    const now = Date.now()
    const cached = RowAssembly.refTreeCache.get(cacheKey)
    if (cached && cached.version === version && cached.expiresAt > now) {
      return cached.tree
    }

    const tree = this.pruneRefTree(
      table.slug,
      store,
      await this.buildRefTree(table, selected),
    )
    RowAssembly.refTreeCache.delete(cacheKey)
    if (RowAssembly.refTreeCache.size >= RowAssembly.REF_TREE_CACHE_MAX) {
      // `Map` iterates in insertion order: the first key is the oldest.
      const oldest = RowAssembly.refTreeCache.keys().next().value
      if (oldest !== undefined) RowAssembly.refTreeCache.delete(oldest)
    }
    RowAssembly.refTreeCache.set(cacheKey, {
      version,
      tree,
      expiresAt: now + RowAssembly.REF_TREE_TTL_MS,
    })
    return tree
  }

  /**
   * The raw document becomes the API `Row`.
   *
   * @param store With the store, the `_schema` defaults fill in what the
   *   document lacks (an absent list becomes `[]`). A **projected** read does not
   *   pass the store: there the absence of the key is the signal the client uses
   *   (see `normalizeListArity`).
   */
  transformRow(doc: Document, fields: Field[] = [], store?: RowStore): Row {
    let raw: Document = doc
    if (store) raw = ModelCast.applyDefaults(store.fields, raw)
    // Every `ObjectId` becomes text, at any depth (refs included).
    const row = ModelEntity.toEntity<SerializedDocument>({}, raw)
    row['_id'] = ObjectIds.idOfOrNull(doc['_id']) ?? ''
    // From here on the document is a Row, and normalize operates on it.
    this.assertRow(row)
    // Read-compat: wraps in an array the single FK of OWNS_FK fields.
    this.links.normalizeReadProjection(fields, row)
    this.normalizeListArity(fields, row)
    return row
  }

  /**
   * The driver boundary: the raw document enters the typed vocabulary
   * after `ModelEntity.toEntity`, with `_id` already as text.
   */
  private assertRow(value: SerializedDocument): asserts value is Row {
    if (typeof value['_id'] !== 'string') {
      throw new Error('Invalid row: _id must be string')
    }
  }

  /**
   * A list field (`list`/`embedded`) leaves the API as an array, never `null`:
   * an old row stores `comentarios`, `tarefas` and `anexos` as `null`, and the
   * `RowResultValue` type promises an array.
   *
   * It only touches a **present** key: the listing `?fields=` projection omits the
   * field, and the absence of the key is the signal the client uses to know the
   * group has not arrived yet. Inventing `[]` there would make a PUT delete the items that
   * never arrived.
   */
  private normalizeListArity(fields: Field[], row: Row): void {
    for (const field of fields) {
      const arity = ROW_FIELD_ARITY[field.type]
      if (arity !== 'list' && arity !== 'embedded') continue
      if (!(field.slug in row)) continue
      if (row[field.slug] === null || row[field.slug] === undefined) {
        row[field.slug] = []
      }
    }
  }

  /**
   * The tail of every read and write that returns the assembled row: hydrates the
   * links, loads the ref tree and transforms. `populate: false` skips
   * the first two.
   */
  async assembled(
    row: RowDocument,
    table: RowTable,
    store: RowStore,
    populate = true,
  ): Promise<Row> {
    const fields = table.fields ?? []
    if (populate) {
      const tree = await this.refTreeOf(table, store)
      await this.links.hydrate(fields, [row])
      await RefLoader.loadRefTree([row], tree)
    }
    return this.transformRow(row, fields, store)
  }

  /**
   * A page read: hydrates the links and loads the refs of all rows
   * at once, and transforms. A projected read (`fields`) does not apply the
   * defaults: there the absence of the key is the "did not come" signal.
   */
  async assembledMany(
    rows: RowDocument[],
    table: RowTable,
    store: RowStore,
    tree: RefNode[],
    projected: Field[] | undefined,
  ): Promise<Row[]> {
    const fields = projected ?? table.fields ?? []

    try {
      await this.links.hydrate(fields, rows)
    } catch (error) {
      logger.error(
        { err: error },
        `[row.repository > findMany][hydrate-error] slug=${table.slug} rows=${rows.length}:`,
      )
      throw error
    }

    try {
      await RefLoader.loadRefTree(rows, tree)
    } catch (error) {
      logger.error(
        { err: error },
        `[row.repository > findMany][populate-error] slug=${table.slug} ` +
          `rows=${rows.length} paths=${tree.map((node) => node.path).join(', ')}:`,
      )
      throw error
    }

    let defaultsFrom: RowStore | undefined = store
    if (projected) defaultsFrom = undefined
    return rows.map((row) => this.transformRow(row, fields, defaultsFrom))
  }
}
