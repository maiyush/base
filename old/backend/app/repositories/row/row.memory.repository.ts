import { left, right, RowValues } from '@lowcodejs/shared'
import type {
  Either,
  Field,
  FieldValue,
  QueryFilter,
  QueryValue,
  Row,
  RowWriteDocument,
  UpdateOperators,
} from '@lowcodejs/shared'

import type { InvalidRawDocumentKey } from '#core/write-refusal'
import { ModelCast } from '#repositories/shared/model-cast'
import { ModelEntity } from '#repositories/shared/model-entity'
import { ObjectIds } from '#repositories/shared/object-id'

import { RowRepository } from './row.repository'
import type {
  RowAudit,
  RowBatch,
  RowFieldValue,
  RowFindCriteria,
  RowGroupItemAdd,
  RowGroupItemDelete,
  RowGroupItemUpdate,
  RowListCriteria,
  RowMoveListPayload,
  RowPlainCriteria,
  RowReorderPayload,
  RowSlug,
  RowSlugSource,
  RowSourceImport,
  RowTable,
} from './row.repository'

/**
 * The rows of the dynamic tables in memory, for unit specs (`domain.md`
 * §5.3): the rows of each table live in `rows`, by slug, as plain `Row`s.
 * Every answer is a copy, so a spec never changes the "database" by
 * reference.
 *
 * Like the real one, trash and restore touch only rows on the other side of
 * `trashedAt`, delete only trashed rows, and `creatorId` narrows every batch to
 * that creator. The table's space in the database (lifecycle) is a no-op:
 * memory has no collection to create, rename or drop. There are no links nor
 * refs to load: an assembled read is the stored row.
 */
// shortcut: filters understand equality on a top-level key (a scalar matches
// a list that holds it; `_id` compares as text), `$in`, `$nin`, `$ne`,
// `$exists`, `$and` and `$or`; any other operator throws, so a spec never
// passes against a filter memory ignored. Sort, collation and projection are
// not applied, and `linkFilter` answers no filter. Upgrade when a spec needs
// them.
export class RowMemoryRepository extends RowRepository {
  private sequence = 0

  constructor(
    private readonly now: Date = new Date(0),
    readonly rows: Map<string, Row[]> = new Map(),
  ) {
    super()
  }

  /**
   * Seeds raw documents, as the driver keeps them (no timestamp is added):
   * what a spec of the raw paths (import, clone, export) starts from.
   */
  seed(slug: string, ...docs: RowWriteDocument[]): void {
    for (const doc of docs)
      this.of(slug).push(ModelEntity.toEntity<Row>({}, structuredClone(doc)))
  }

  /** The rows of `slug`, as a spec seeds or reads them. */
  of(slug: string): Row[] {
    const rows = this.rows.get(slug) ?? []
    this.rows.set(slug, rows)
    return rows
  }

  async sync(table: RowTable): Promise<void> {
    this.of(table.slug)
  }

  schemaEpoch(): number {
    return 0
  }

  invalidate(): void {}

  invalidateAll(): void {}

  async drop(slug: string): Promise<void> {
    this.rows.delete(slug)
  }

  async rename(oldSlug: string, newSlug: string): Promise<void> {
    const rows = this.rows.get(oldSlug)
    if (!rows) return
    this.rows.delete(oldSlug)
    this.rows.set(newSlug, rows)
  }

  async renameField(
    table: RowTable,
    oldSlug: string,
    newSlug: string,
    group?: string,
  ): Promise<void> {
    for (const row of this.of(table.slug)) {
      if (!group) {
        if (!(oldSlug in row)) continue
        row[newSlug] = row[oldSlug]
        delete row[oldSlug]
        continue
      }
      const items: unknown = row[group]
      if (!Array.isArray(items)) continue
      for (const item of items) {
        if (!ModelCast.isPlainObject(item) || !(oldSlug in item)) continue
        item[newSlug] = item[oldSlug]
        delete item[oldSlug]
      }
    }
  }

  async ensureDatabase(): Promise<void> {}

  async ensurePivot(): Promise<void> {}

  async dropPivot(): Promise<void> {}

  async ensureSourceIndex(): Promise<void> {}

  async dropAll(): Promise<void> {
    this.rows.clear()
  }

  // ── Assembled read ─────────────────────────────────────

  async findOne(
    table: RowTable,
    criteria: RowFindCriteria,
  ): Promise<Row | null> {
    const row = this.of(table.slug).find(
      (candidate) =>
        (criteria.includeTrashed === true || this.isLive(candidate)) &&
        this.matches(candidate, criteria.filter),
    )
    return this.copy(row)
  }

  async findMany(table: RowTable, criteria: RowListCriteria): Promise<Row[]> {
    return this.page(this.select(table, criteria.filter), criteria)
  }

  async findLiveByIds(table: RowTable, ids: string[]): Promise<Row[]> {
    const wanted = new Set(ids)
    return structuredClone(
      this.live(table).filter((row) => wanted.has(row._id)),
    )
  }

  async findByFieldValues(
    table: RowTable,
    fieldSlugs: string[],
    values: string[],
  ): Promise<Row[]> {
    return structuredClone(
      this.live(table).filter((row) =>
        fieldSlugs.some((slug) => values.some((value) => row[slug] === value)),
      ),
    )
  }

  // ── Assembled write ─────────────────────────────────────

  async create(table: RowTable, data: RowWriteDocument): Promise<Row> {
    // The stored document becomes the entity the way the driver's does.
    const row = ModelEntity.toEntity<Row>(
      {},
      {
        ...structuredClone(data),
        _id: this.nextId(),
        createdAt: new Date(this.now),
        updatedAt: null,
        trashedAt: null,
      },
    )
    this.of(table.slug).push(row)
    return structuredClone(row)
  }

  async update(
    table: RowTable,
    id: string,
    data: RowWriteDocument,
  ): Promise<Row | null> {
    const row = this.byId(table, id)
    if (!row) return null
    const changes = structuredClone(data)
    delete changes['_id']
    delete changes['createdAt']
    Object.assign(row, changes, { updatedAt: new Date(this.now) })
    return structuredClone(row)
  }

  async setField(
    table: RowTable,
    id: string,
    slug: string,
    value: FieldValue['value'],
  ): Promise<Row | null> {
    const row = this.byId(table, id)
    if (!row) return null
    Object.assign(row, { [slug]: structuredClone(value) })
    return structuredClone(row)
  }

  async findOneAndUpdate(
    table: RowTable,
    filter: QueryFilter,
    update: UpdateOperators,
  ): Promise<Row | null> {
    const row = this.of(table.slug).find((candidate) =>
      this.matches(candidate, filter),
    )
    if (!row) return null
    this.applySet(row, update)
    return structuredClone(row)
  }

  async addGroupItem(payload: RowGroupItemAdd): Promise<Row> {
    const row = this.byId(payload.table, payload.rowId)
    if (!row) throw new Error('Row not found')
    const item: Row = {
      ...structuredClone(payload.data),
      _id: this.nextId(),
      createdAt: new Date(this.now),
      updatedAt: null,
      trashedAt: null,
    }
    row[payload.groupFieldSlug] = [
      ...this.storedItems(row, payload.groupFieldSlug),
      item,
    ]
    return structuredClone(row)
  }

  async updateGroupItem(payload: RowGroupItemUpdate): Promise<Row> {
    const row = this.byId(payload.table, payload.rowId)
    const item =
      row &&
      this.storedItems(row, payload.groupFieldSlug).find(
        (candidate) => String(candidate._id) === payload.itemId,
      )
    if (!row || !item) throw new Error('Group item not found')
    Object.assign(item, structuredClone(payload.data), {
      updatedAt: new Date(this.now),
    })
    return structuredClone(row)
  }

  async deleteGroupItem(payload: RowGroupItemDelete): Promise<boolean> {
    const row = this.byId(payload.table, payload.rowId)
    if (!row) return false
    const items = this.storedItems(row, payload.groupFieldSlug)
    const kept = items.filter((item) => String(item._id) !== payload.itemId)
    row[payload.groupFieldSlug] = kept
    return kept.length < items.length
  }

  // ── Raw write ────────────────────────────────────────

  async updateMany(
    table: RowTable,
    filter: QueryFilter,
    set: QueryFilter,
  ): Promise<number> {
    const matched = this.of(table.slug).filter((row) =>
      this.matches(row, filter),
    )
    for (const row of matched) Object.assign(row, structuredClone(set))
    return matched.length
  }

  async deleteOne(table: RowTable, id: string): Promise<boolean> {
    return this.remove(table, (row) => String(row._id) === id) > 0
  }

  async reorder(payload: RowReorderPayload): Promise<number> {
    let modified = 0
    for (const item of payload.items) {
      const row = this.owned(payload.table, item._id, payload.creatorId)
      if (!row) continue
      Object.assign(row, { [payload.fieldSlug]: String(item.order) })
      modified += 1
    }
    return modified
  }

  async moveList(payload: RowMoveListPayload): Promise<number> {
    let modified = 0
    for (const item of payload.items) {
      const row = this.byId(payload.table, item._id)
      if (
        !row ||
        (payload.creatorId && this.creatorOf(row) !== payload.creatorId)
      )
        continue
      row[payload.listFieldSlug] = [...payload.listValue]
      if (payload.orderFieldSlug && item.order !== null)
        Object.assign(row, { [payload.orderFieldSlug]: String(item.order) })
      modified += 1
    }
    return modified
  }

  async setFieldValue(
    table: RowTable,
    id: string,
    slug: string,
    value: FieldValue['value'],
  ): Promise<void> {
    const row = this.byId(table, id)
    if (row) Object.assign(row, { [slug]: structuredClone(value) })
  }

  async insertRaw(
    table: RowTable,
    row: RowWriteDocument,
    creator?: string,
  ): Promise<Either<InvalidRawDocumentKey, Row>> {
    const unsafe = RowRepository.unsafeRawDocumentKey(row)
    if (unsafe) return left({ key: unsafe })

    const { _id, createdAt, updatedAt, ...data } = row
    if (creator) data.creator = creator
    // Stored as given, like the raw insert of the driver: no timestamps.
    const stored = ModelEntity.toEntity<Row>(
      {},
      { ...structuredClone(data), _id: this.nextId() },
    )
    this.of(table.slug).push(stored)
    return right({
      ...ModelEntity.toEntity<Row>({}, stored),
      createdAt: new Date(this.now),
      updatedAt: new Date(this.now),
      trashedAt: null,
    })
  }

  async insertManyRaw(
    table: RowTable,
    rows: RowWriteDocument[],
  ): Promise<string[]> {
    const ids: string[] = []
    for (const row of rows) {
      const created = await this.create(table, row)
      ids.push(created._id)
    }
    return ids
  }

  async importFromSource(
    table: RowTable,
    batch: RowSourceImport,
  ): Promise<number> {
    let written = 0
    for (const item of batch.items) {
      const found = this.of(table.slug).find((row) => {
        const source: unknown = row['_source']
        return (
          ModelCast.isPlainObject(source) &&
          source['connectionId'] === batch.connectionId &&
          source['sourceId'] === item.sourceId
        )
      })
      if (found) {
        const same = Object.entries(item.values).every(
          ([slug, value]) =>
            JSON.stringify(value ?? null) ===
            JSON.stringify(found[slug] ?? null),
        )
        if (same) continue
        Object.assign(found, structuredClone(item.values), {
          updater: batch.userId,
        })
        written += 1
        continue
      }
      this.of(table.slug).push(
        ModelEntity.toEntity<Row>(
          {},
          {
            ...structuredClone(item.values),
            _id: this.nextId(),
            _source: {
              connectionId: batch.connectionId,
              collection: batch.collection,
              sourceId: item.sourceId,
            },
            creator: batch.userId,
            updater: batch.userId,
            status: 'published',
            createdAt: new Date(this.now),
            updatedAt: new Date(this.now),
            trashedAt: null,
          },
        ),
      )
      written += 1
    }
    return written
  }

  async rewriteRows(
    table: RowTable,
    rewrite: (
      row: RowWriteDocument,
    ) => Readonly<Record<string, unknown>> | null,
  ): Promise<number> {
    let changed = 0
    for (const row of this.of(table.slug)) {
      const set = rewrite(this.raw(row))
      if (!set) continue
      Object.assign(row, set)
      changed += 1
    }
    return changed
  }

  // ── Raw read ────────────────────────────────────────

  async findPlain(table: RowTable, criteria: RowPlainCriteria): Promise<Row[]> {
    return this.page(
      this.of(table.slug).filter((row) => this.matches(row, criteria.filter)),
      criteria,
    )
  }

  async findAllRaw(
    table: RowTable,
    options: {
      readonly filter?: QueryFilter
      readonly linkFields?: Field[]
    } = {},
  ): Promise<RowWriteDocument[]> {
    return this.live(table)
      .filter((row) => this.matches(row, options.filter ?? {}))
      .map((row) => this.raw(row))
  }

  async findFieldsById(
    table: RowTable,
    id: string,
    paths: string[],
  ): Promise<RowWriteDocument | null> {
    const row = this.byId(table, id)
    if (!row) return null
    const picked: Record<string, unknown> = { _id: row._id }
    for (const path of paths) {
      if (path in row) picked[path] = structuredClone(row[path])
    }
    return ModelEntity.toEntity<RowWriteDocument>({}, picked)
  }

  async distinctValues(
    table: RowTable,
    slug: string,
    filter: QueryFilter,
  ): Promise<unknown[]> {
    const values: unknown[] = []
    for (const row of this.of(table.slug)) {
      if (!this.matches(row, filter)) continue
      const value: unknown = row[slug]
      let list: unknown[] = [value]
      if (Array.isArray(value)) list = value
      for (const item of list) {
        if (item !== undefined && !values.includes(item)) values.push(item)
      }
    }
    return values
  }

  async count(table: RowTable, filter: QueryFilter): Promise<number> {
    return this.select(table, filter).length
  }

  async countByValue(
    table: RowTable,
    slug: string,
    value: QueryValue,
    options: {
      readonly excludeId?: string | null
      readonly includeTrashed?: boolean
    } = {},
  ): Promise<number> {
    return this.of(table.slug).filter(
      (row) =>
        (options.includeTrashed === true || this.isLive(row)) &&
        String(row._id) !== options.excludeId &&
        this.matches(row, { [slug]: value }),
    ).length
  }

  async idsByValue(
    table: RowTable,
    slug: string,
    value: string,
    page: { readonly skip: number; readonly limit: number },
  ): Promise<string[]> {
    return this.of(table.slug)
      .filter((row) => ObjectIds.refId(row[slug]) === value)
      .slice(page.skip, page.skip + page.limit)
      .map((row) => row._id)
  }

  async filledValues(
    table: RowTable,
    slug: string,
    excludeId?: string,
  ): Promise<RowFieldValue[]> {
    return this.live(table)
      .filter(
        (row) =>
          row[slug] !== null &&
          row[slug] !== undefined &&
          String(row._id) !== excludeId,
      )
      .map((row) => ({ id: row._id, value: structuredClone(row[slug]) }))
  }

  async listPaths(table: RowTable): Promise<Set<string>> {
    const paths = new Set<string>()
    for (const [path, schema] of Object.entries(table._schema))
      if (Array.isArray(schema)) paths.add(path)
    return paths
  }

  // ── Slug compartilhavel ─────────────────────────────────

  async rowSlugs(table: RowTable, excludeId?: string): Promise<string[]> {
    return this.of(table.slug)
      .filter((row) => String(row._id) !== excludeId)
      .flatMap((row) => row.sharedRowSlug ?? [])
  }

  async slugSources(
    table: RowTable,
    fieldSlug: string | null,
    options: { readonly pending: boolean },
  ): Promise<RowSlugSource[]> {
    return this.of(table.slug)
      .filter((row) => {
        if (!options.pending || !fieldSlug) return true
        const value = row[fieldSlug]
        return (
          this.isLive(row) &&
          !row.sharedRowSlug &&
          value !== null &&
          value !== undefined &&
          value !== ''
        )
      })
      .map((row) => {
        let value: unknown = null
        if (fieldSlug) value = structuredClone(row[fieldSlug])
        return { id: row._id, value }
      })
  }

  async setSlugs(
    table: RowTable,
    slugs: RowSlug[],
    options: { readonly onlyEmpty: boolean },
  ): Promise<void> {
    for (const item of slugs) {
      const row = this.byId(table, item.id)
      if (!row || (options.onlyEmpty && row.sharedRowSlug)) continue
      row.sharedRowSlug = item.slug
    }
  }

  // ── Link ─────────────────────────────────────────────

  async linkFilter(): Promise<QueryFilter | null> {
    return null
  }

  async emptyLinkFilter(): Promise<QueryFilter | null> {
    return null
  }

  // ── Trash ─────────────────────────────────────────────

  async bulkTrash(batch: RowBatch): Promise<number> {
    const live = this.pick(batch, (row) => this.isLive(row))
    for (const row of live) row.trashedAt = new Date(this.now)
    return live.length
  }

  async bulkRestore(batch: RowBatch): Promise<number> {
    const trashed = this.pick(batch, (row) => !this.isLive(row))
    for (const row of trashed) row.trashedAt = null
    return trashed.length
  }

  async deletableIds(batch: RowBatch): Promise<string[]> {
    return this.pick(batch, (row) => !this.isLive(row)).map((row) => row._id)
  }

  async bulkDelete(batch: RowBatch): Promise<number> {
    const gone = new Set(await this.deletableIds(batch))
    return this.remove(batch.table, (row) => gone.has(row._id))
  }

  async emptyTrash(table: RowTable, creatorId?: string): Promise<number> {
    return this.remove(
      table,
      (row) =>
        !this.isLive(row) && (!creatorId || this.creatorOf(row) === creatorId),
    )
  }

  // ── One field across all rows ─────────────────────────

  async pullValues(
    table: RowTable,
    fieldSlug: string,
    ids: string[],
  ): Promise<number> {
    const gone = new Set(ids)
    let changed = 0
    for (const row of this.of(table.slug)) {
      const values: unknown = row[fieldSlug]
      if (!Array.isArray(values)) continue
      const kept = values.filter((value) => !gone.has(String(value)))
      if (kept.length === values.length) continue
      row[fieldSlug] = kept
      changed += 1
    }
    return changed
  }

  async clearField(table: RowTable, fieldSlug: string): Promise<number> {
    let changed = 0
    for (const row of this.of(table.slug)) {
      if (row[fieldSlug] === null || row[fieldSlug] === undefined) continue
      delete row[fieldSlug]
      changed += 1
    }
    return changed
  }

  async clearFieldValue(
    table: RowTable,
    fieldSlug: string,
    value: string,
  ): Promise<number> {
    let changed = 0
    for (const row of this.of(table.slug)) {
      if (ObjectIds.refId(row[fieldSlug]) !== value) continue
      row[fieldSlug] = null
      changed += 1
    }
    return changed
  }

  // ── Reads without hydrating ───────────────────────────────

  async fieldValues(
    table: RowTable,
    slug: string,
    options: {
      readonly group?: string
      readonly includeTrashed?: boolean
    } = {},
  ): Promise<unknown[]> {
    const { group } = options
    const rows = this.of(table.slug).filter(
      (row) => options.includeTrashed === true || this.isLive(row),
    )
    if (!group) return rows.map((row): unknown => row[slug])
    return rows.flatMap((row) => {
      const items: unknown = row[group]
      if (!Array.isArray(items)) return []
      return items.map((item) => {
        if (!ModelCast.isPlainObject(item)) return undefined
        return item[slug]
      })
    })
  }

  async countReferences(
    table: RowTable,
    paths: string[],
    value: string,
  ): Promise<number> {
    return this.of(table.slug).filter((row) =>
      paths.some((path) => this.holds(row, path, value)),
    ).length
  }

  async countLive(table: RowTable): Promise<number> {
    return this.live(table).length
  }

  async findAudit(table: RowTable, id: string): Promise<RowAudit | null> {
    const row = this.byId(table, id)
    if (!row) return null
    return {
      creator: row.creator,
      updater: row.updater,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }
  }

  // ── Apoio ───────────────────────────────────────────────

  /** A stored row as the raw document a driver read answers. */
  private raw(row: Row): RowWriteDocument {
    return ModelEntity.toEntity<RowWriteDocument>({}, structuredClone(row))
  }

  private nextId(): string {
    this.sequence += 1
    return this.sequence.toString(16).padStart(24, '0')
  }

  /** `path` (field, or `grupo.campo`) holds `value`, alone or in a list. */
  private holds(row: Row, path: string, value: string): boolean {
    const [head = '', field] = path.split('.')
    const found: unknown = row[head]
    let values: unknown[] = [found]
    if (Array.isArray(found)) values = found
    if (field)
      values = values.flatMap((item): unknown => {
        if (!ModelCast.isPlainObject(item)) return []
        return item[field]
      })
    return values.flat().some((item) => ObjectIds.refId(item) === value)
  }

  /** The stored items of a group, as the driver keeps them: documents only. */
  private storedItems(row: Row, slug: string): Row[] {
    const raw = row[slug]
    if (!Array.isArray(raw)) return []
    return raw.filter((item) => RowValues.isRowDocument(item))
  }

  /** Live: not in the trash (a raw seed may have no `trashedAt` at all). */
  private isLive(row: Row): boolean {
    return row.trashedAt === null || row.trashedAt === undefined
  }

  private live(table: RowTable): Row[] {
    return this.of(table.slug).filter((row) => this.isLive(row))
  }

  private select(table: RowTable, filter: QueryFilter): Row[] {
    return this.of(table.slug).filter((row) => this.matches(row, filter))
  }

  private page(
    rows: Row[],
    criteria: { readonly skip?: number; readonly limit?: number },
  ): Row[] {
    let page = rows.slice(criteria.skip ?? 0)
    if (criteria.limit && criteria.limit > 0)
      page = page.slice(0, criteria.limit)
    return structuredClone(page)
  }

  private byId(table: RowTable, id: string): Row | undefined {
    return this.of(table.slug).find((row) => String(row._id) === id)
  }

  private owned(
    table: RowTable,
    id: string,
    creatorId: string | undefined,
  ): Row | undefined {
    const row = this.byId(table, id)
    if (!row || !this.isLive(row)) return undefined
    if (creatorId && this.creatorOf(row) !== creatorId) return undefined
    return row
  }

  private pick(batch: RowBatch, state: (row: Row) => boolean): Row[] {
    const ids = new Set(batch.ids)
    return this.of(batch.table.slug).filter(
      (row) =>
        ids.has(row._id) &&
        state(row) &&
        (!batch.creatorId || this.creatorOf(row) === batch.creatorId),
    )
  }

  private remove(table: RowTable, gone: (row: Row) => boolean): number {
    const rows = this.of(table.slug)
    const kept = rows.filter((row) => !gone(row))
    this.rows.set(table.slug, kept)
    return rows.length - kept.length
  }

  private creatorOf(row: Row): string | null {
    return ObjectIds.refId(row.creator)
  }

  private matches(
    row: Row,
    filter: Readonly<Record<string, unknown>>,
  ): boolean {
    return Object.entries(filter).every(([key, expected]) => {
      if (key === '$and' || key === '$or') {
        const parts: unknown = expected
        if (!Array.isArray(parts))
          throw new Error(`RowMemoryRepository: ${key} needs a list`)
        const clauses = parts.filter((part) => ModelCast.isPlainObject(part))
        if (key === '$and')
          return clauses.every((part) => this.matches(row, part))
        return clauses.some((part) => this.matches(row, part))
      }
      if (key.startsWith('$'))
        throw new Error(
          `RowMemoryRepository: query operator ${key} not supported`,
        )
      return this.condition(this.valueAt(row, key), expected)
    })
  }

  private valueAt(row: Row, key: string): unknown {
    if (key === '_id') return String(row._id)
    return row[key]
  }

  /** One key's condition: a value, or `{ $in | $nin | $ne | $exists }`. */
  private condition(value: unknown, expected: unknown): boolean {
    if (
      !ModelCast.isPlainObject(expected) ||
      !Object.keys(expected).some((key) => key.startsWith('$'))
    )
      return this.equals(value, expected)
    return Object.entries(expected).every(([operator, operand]) => {
      let list: unknown[] = []
      if (Array.isArray(operand)) list = operand
      const BY_OPERATOR: Record<string, () => boolean> = {
        $in: () => list.some((item) => this.equals(value, item)),
        $nin: () => !list.some((item) => this.equals(value, item)),
        $ne: () => !this.equals(value, operand),
        $exists: () => (value !== undefined) === Boolean(operand),
      }
      const check = BY_OPERATOR[operator]
      if (!check)
        throw new Error(
          `RowMemoryRepository: query operator ${operator} not supported`,
        )
      return check()
    })
  }

  /** As in Mongo, a scalar matches a list that holds it; ids compare as text. */
  private equals(value: unknown, expected: unknown): boolean {
    if (Array.isArray(value) && !Array.isArray(expected))
      return value.some((item) => this.equals(item, expected))
    const valueId = ObjectIds.idOfOrNull(value)
    const expectedId = ObjectIds.idOfOrNull(expected)
    if (valueId !== null && expectedId !== null && typeof value !== 'number')
      return valueId === expectedId
    return value === expected
  }

  private applySet(row: Row, update: UpdateOperators): void {
    for (const [operator, changes] of Object.entries(update)) {
      if (operator !== '$set')
        throw new Error(
          `RowMemoryRepository: update operator ${operator} not supported`,
        )
      Object.assign(row, changes)
    }
  }

  private copy(row: Row | undefined): Row | null {
    if (!row) return null
    return structuredClone(row)
  }
}
