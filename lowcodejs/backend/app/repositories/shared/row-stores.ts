import { UNSAFE_COLLECTION_NAME_REGEX } from '@lowcodejs/shared'
import { TableSchemas } from '@lowcodejs/shared'
import type { Field, GroupConfiguration, TableSchema } from '@lowcodejs/shared'

import type { RowTable } from '#repositories/row/row.repository'
import type { RowDriver } from '#repositories/shared/row-driver'
import { RowStore } from '#repositories/shared/row-store'

/**
 * The compiled stores of the dynamic tables, on the installation driver: the
 * `_schema` of each table becomes a `RowStore`, cached in the process by the
 * schema signature. `RowRepository` mechanism.
 */
export class RowStores {
  constructor(private readonly driver: () => Promise<RowDriver>) {}

  /**
   * Cache of the compiled stores, by `table._id`. Reused while the `version`
   * matches; only recompiles when the schema signature changes.
   */
  private static readonly storeCache = new Map<
    string,
    { version: string; store: RowStore }
  >()

  /**
   * In-flight compilations, by the same key and signature. Two requests that
   * arrive together on the first write to a new table both missed the cache
   * and opened the driver in parallel: on Postgres the concurrent DDL
   * (`CREATE TABLE IF NOT EXISTS`) blows up with 23505/42P07, and on Mongo
   * `ensureIndexes` runs twice. The second waits for the first.
   */
  private static readonly inFlight = new Map<string, Promise<RowStore>>()

  /**
   * Counter of schema changes in the process. Bumps when an already
   * known table is recompiled with a different signature, that is, when a
   * field/group actually changed (the first compile of each table, on cold
   * boot, does NOT bump). Consumed by the ref tree cache: it depends on the
   * schema of the related tables, whose changes do not bump the `updatedAt`
   * of the root table.
   */
  private static schemaEpochValue = 0

  schemaEpoch(): number {
    return RowStores.schemaEpochValue
  }

  invalidate(tableId: string): void {
    RowStores.storeCache.delete(tableId)
    RowStores.storeCache.delete(this.draftKey(tableId))
  }

  /**
   * The draft (`TableSchemas.draft`) is the same table with every field
   * optional, and arrives with `updatedAt` at epoch zero as a sentinel. It had the
   * same cache key as the real table: each switch between auto-save
   * and read was a cache miss that bumped the epoch (invalidating every ref
   * tree) and, on Postgres, ran the whole DDL again. Own entry.
   */
  private draftKey(tableId: string): string {
    return `${tableId}:draft`
  }

  private cacheKey(id: string, table: RowTable): string {
    if (table.updatedAt && new Date(table.updatedAt).getTime() === 0)
      return this.draftKey(id)
    return id
  }

  /**
   * Cheap signature of what affects the compiled schema. Prefers `updatedAt`
   * (field/group editing persists `_schema` in the Table doc and bumps updatedAt);
   * falls back to a derived signature when the timestamp is not in the payload.
   *
   * CONTRACT: whoever opens the store AFTER writing `_schema` must pass the
   * **post-update** doc (the `findOneAndUpdate` return), never what was
   * read before the `$set`. With the old `updatedAt` the version matches the cache
   * entry, the store of the OLD `_schema` comes back and the epoch does not bump. We do not
   * version by content because the store opens on every row read:
   * it would be one `JSON.stringify` of `_schema` per request.
   */
  private signature(table: RowTable): string {
    // `updatedAt` alone collided: two writes to the same table within the
    // same millisecond (creating field after field, in an import) gave the
    // same version, and the cache served the store of the previous shape — on Postgres
    // that is a column that does not exist, and the value disappears on insert. The summary
    // of the fields is cheap (one string per field) and closes the race.
    const summarize = (fields: Field[] | undefined): string =>
      (fields ?? [])
        .map(
          (field) =>
            `${field.slug}:${field.type}:${field.format ?? ''}:${Number(field.multiple)}:${Number(field.required)}:` +
            `${Number(field.showInFilter)}:${(field.validations ?? []).map((v) => v.rule).join('+')}:` +
            `${field.relationship?.onDelete ?? ''}:${Number(field.relationship?.mirror?.multiple ?? false)}`,
        )
        .join(',')
    const fields = summarize(table.fields)
    // Subfields go into the signature: only the group slug kept the old store
    // in the cache when a subfield was born at the same instant as the previous
    // write, and the subfield value disappeared on write.
    const groups = (table.groups ?? [])
      .map((group) => `${group.slug}(${summarize(group.fields)})`)
      .join(',')
    const shape = `f:${fields}|g:${groups}|s:${table.slug}`
    // `getTime()`, not `String(date)`: the Date text stops at the second, and
    // creating the field and making it optional in the same second served the store with the
    // old `required` -- the CSV worker blew up with "Informe nome".
    if (table.updatedAt)
      return `t:${new Date(table.updatedAt).getTime()}|${shape}`
    return `${shape}|schema:${JSON.stringify({
      _schema: table._schema,
      groups: table.groups,
    })}`
  }

  /**
   * The `_schema` with the groups resolved: the embedded of a group with live
   * fields is rebuilt from them; without fields, the group `_schema` stays.
   */
  private resolveSchema(table: RowTable): TableSchema {
    const resolved: TableSchema = {}
    for (const [key, value] of Object.entries(table._schema)) {
      if (!Array.isArray(value) || value[0]?.type !== 'Embedded') {
        resolved[key] = value
        continue
      }
      let embedded = value[0].schema || {}
      let group: GroupConfiguration | undefined
      if (Array.isArray(table.groups)) {
        group = table.groups.find((g) => g.slug === key)
      }
      if (group && Array.isArray(group.fields) && group.fields.length > 0) {
        embedded = TableSchemas.of(group.fields)
      } else if (Object.keys(embedded).length === 0 && group?._schema) {
        embedded = group._schema
      }
      resolved[key] = [{ type: 'Embedded', schema: embedded, required: false }]
    }
    return resolved
  }

  /**
   * The store of a table's rows (compiled from `_schema` and cached by the
   * schema signature).
   */
  async open(table: RowTable): Promise<RowStore> {
    if (!table.slug) throw new Error('Table slug not found')
    // The slug becomes a collection/table name in the driver. `provision` already
    // checks it, but it is only one of the doors: every row read and write goes
    // through here, and it is here that the guard applies to all.
    if (UNSAFE_COLLECTION_NAME_REGEX.test(table.slug))
      throw new Error('Table slug is not a safe collection name')
    if (!table._schema) throw new Error('Table schema not found')

    const id = table._id?.toString()
    if (!id) throw new Error('Table _id not found')

    const version = this.signature(table)
    const key = this.cacheKey(id, table)
    const cached = RowStores.storeCache.get(key)
    if (cached && cached.version === version) return cached.store

    // Recompiling an already known table with another signature = the schema changed.
    // Bumps the epoch to invalidate the ref trees that depend on it.
    if (cached && cached.version !== version) {
      RowStores.schemaEpochValue += 1
    }

    const flightKey = `${key}@${version}`
    const pending = RowStores.inFlight.get(flightKey)
    if (pending) return pending

    const compiling = this.compile(id, key, version, table)
    RowStores.inFlight.set(flightKey, compiling)
    try {
      return await compiling
    } finally {
      RowStores.inFlight.delete(flightKey)
    }
  }

  private async compile(
    id: string,
    key: string,
    version: string,
    table: RowTable,
  ): Promise<RowStore> {
    const store = await (
      await this.driver()
    ).open({
      id,
      slug: table.slug,
      table,
      fields: RowStore.rowFieldSpecs(this.resolveSchema(table)),
    })

    RowStores.storeCache.set(key, { version, store })
    return store
  }

  invalidateAll(): void {
    RowStores.storeCache.clear()
  }
}
