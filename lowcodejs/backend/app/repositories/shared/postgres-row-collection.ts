import type { Merge } from '@lowcodejs/shared'
import type { Document, UpdateManyModel, UpdateOneModel, WithId } from 'mongodb'
import { ObjectId } from 'mongodb'
import type { Pool } from 'pg'

import { ModelRegistry } from '#core/define-model'
import type { AnyModelDefinition, FieldSpec } from '#core/define-model'
import { TransactionContext } from '#core/transaction-context'
import type { Queryable } from '#core/transaction-context'
import { TransactionScope } from '#repositories/shared/data-transaction'
import { ModelCast, WRITE } from '#repositories/shared/model-cast'
import { ModelUpdate } from '#repositories/shared/model-update'
import { ModelValidation } from '#repositories/shared/model-validation'
import { PostgresSql } from '#repositories/shared/postgres'
import type {
  ColumnSpec,
  GroupShape,
  TableShape,
} from '#repositories/shared/postgres-column-map'
import type { PostgresColumnMap } from '#repositories/shared/postgres-column-map'
import type {
  FilterContext,
  PostgresSqlTranslator,
} from '#repositories/shared/postgres-sql-translator'
import { Params } from '#repositories/shared/postgres-sql-translator'
import { RowCollection } from '#repositories/shared/row-collection'
import type {
  RowBulkOperation,
  RowBulkWriteOptions,
  RowBulkWriteResult,
  RowDeleteResult,
  RowFindOneAndUpdateOptions,
  RowFindOptions,
  RowFindResult,
  RowInsertManyResult,
  RowInsertOneResult,
  RowUpdateOptions,
  RowUpdateResult,
} from '#repositories/shared/row-collection'

export type PostgresRowCollectionInput = {
  pool: Pool
  /** The schema of the current plan, resolved on every access (like the Mongo `db`). */
  schema: () => string
  definition: AnyModelDefinition
  shape: TableShape
}

/** What the factory adds: the injected translator and column map. */
type PostgresRowCollectionDeps = Merge<
  PostgresRowCollectionInput,
  {
    translator: PostgresSqlTranslator
    columnMap: PostgresColumnMap
  }
>

/**
 * The `RowCollection` over Postgres: the same grammar the
 * `ScopedCollection` runs on Mongo, translated to SQL over the
 * relational shape of the table (`postgres-column-map`). Cast, defaults and `strict` are the
 * same as `cast` — the document that comes out of here is what would come out of Mongo,
 * with `ObjectId` in the ids, so consumers cannot tell the databases apart.
 *
 * Group (FIELD_GROUP) and child table: the read aggregates it back into an array
 * (`jsonb_agg` per parent), and writing the whole array rewrites the parent
 * rows — what `RowStore.save` already does on Mongo with the subdocument.
 *
 * A write that touches more than one table (row + children, `bulkWrite`) runs in a
 * transaction: the request one (`UnitOfWork.run`), or its own.
 */
export class PostgresRowCollection extends RowCollection {
  readonly definition: AnyModelDefinition
  private readonly fields: Record<string, FieldSpec>
  private readonly pool: Pool
  private readonly schema: () => string
  private readonly shape: TableShape
  private readonly translator: PostgresSqlTranslator
  private readonly columnMap: PostgresColumnMap

  constructor(input: PostgresRowCollectionDeps) {
    super()
    this.translator = input.translator
    this.columnMap = input.columnMap
    this.pool = input.pool
    this.schema = input.schema
    this.definition = input.definition
    this.shape = input.shape
    this.fields = ModelRegistry.storedFields(input.definition)
  }

  // ── Infra ───────────────────────────────────────────────

  private table(): string {
    return PostgresSql.qualified(this.schema(), this.shape.table)
  }

  private context(): FilterContext {
    return {
      schema: this.schema(),
      shape: this.shape,
      alias: 't',
      params: new Params(),
    }
  }

  private async run<R extends Document = Document>(
    text: string,
    values: unknown[] = [],
    executor: Queryable = TransactionScope.queryableOf(this.pool),
  ): Promise<R[]> {
    return PostgresSql.pgRows<R>(executor, text, values)
  }

  /** Inside the current transaction, or in a short one of its own. */
  private async transact<T>(cb: (client: Queryable) => Promise<T>): Promise<T> {
    const current = TransactionContext.currentPgClient()
    if (current) return cb(current)

    return TransactionScope.withPgTransaction(this.pool, cb, {
      rollbackLog: '[postgres-row-collection] ROLLBACK falhou:',
      mapError: PostgresSql.translatePgError,
    })
  }

  // ── Document <-> row ─────────────────────────────────

  private strict(doc: Document): Document {
    if (this.definition.strict === false) return doc
    return ModelCast.strictDocument(this.fields, doc)
  }

  prepare(doc: Document): Document {
    const now = new Date()
    const out = ModelCast.castDocument(
      this.fields,
      ModelCast.applyDefaults(this.fields, this.strict(doc)),
      WRITE,
    )
    ModelValidation.validateDocument(this.fields, out)
    return { createdAt: now, updatedAt: now, ...out }
  }

  prepareReplacement(doc: Document): Document {
    const out = ModelCast.castDocument(this.fields, this.strict(doc), WRITE)
    ModelValidation.validateDocument(this.fields, out)
    return out
  }

  /** The value of a column, as `pg` sends it. */
  private columnValue(column: ColumnSpec, value: unknown): unknown {
    if (value === undefined || value === null) return null
    if (column.type === 'jsonb')
      return JSON.stringify(Params.toJsonReady(value))
    if (column.list) {
      let items = value
      if (!Array.isArray(items)) items = [items]
      return Params.toSqlValue(items)
    }
    return Params.toSqlValue(value)
  }

  /** The row read, back to the document vocabulary (`ObjectId` ids, dates). */
  private fromRow(row: Document): WithId<Document> {
    const doc: Document = {}
    for (const [key, value] of Object.entries<unknown>(row)) {
      // `_source` only exists on an imported record; on Mongo the key is absent,
      // and the response does not invent it here.
      if (key === '_source' && value === null) continue
      // A `NULL` column of a field without default is the field that never got a value:
      // on Mongo the key does not even exist, and the response came out with `null` only here.
      // With a default (`trashedAt`, `status`) and lists, Mongo writes the
      // key, and it stays. Limit: a `null` stored on purpose also disappears
      // here, where Mongo would return it.
      const spec = this.fields[key]
      if (
        value === null &&
        spec &&
        spec.default === undefined &&
        spec.kind !== 'array'
      )
        continue
      // Group items follow the same rule (the child table also has a
      // NULL column for a subfield without value).
      let itemFields: FieldSpec['fields'] | undefined
      if (spec?.kind === 'array') itemFields = spec.of?.fields
      if (itemFields && Array.isArray(value)) {
        doc[key] = value.map((item: unknown) => {
          if (!item || typeof item !== 'object' || Array.isArray(item))
            return item
          const kept: Document = {}
          const entries: Array<[string, unknown]> = Object.entries(item)
          for (const [itemKey, itemValue] of entries) {
            const itemSpec = itemFields[itemKey]
            if (
              itemValue === null &&
              itemSpec &&
              itemSpec.default === undefined &&
              itemSpec.kind !== 'array'
            )
              continue
            kept[itemKey] = itemValue
          }
          return kept
        })
        continue
      }
      doc[key] = value
    }
    // Group items arrive from jsonb with dates as text and ids as text;
    // the shape cast returns them as `Date` and `ObjectId`, as on Mongo.
    const cast = ModelCast.castDocument(this.fields, doc)
    // Every row has `_id`: the field comes from the converted document itself.
    const id: unknown = cast._id
    if (!(id instanceof ObjectId)) throw new Error('Linha do Postgres sem _id')
    return { ...cast, _id: id }
  }

  // ── Read ─────────────────────────────────────────────

  private selectSql(
    filter: Document,
    options: RowFindOptions | undefined,
    context: FilterContext,
  ): string {
    const { columns, groups } = this.translator.compileProjection(
      this.shape,
      options?.projection,
    )
    const selects = [
      this.translator.selectList('t', columns),
      ...groups.map((group) =>
        this.translator.groupAggregate(this.schema(), 't', group),
      ),
    ]
    const where = this.translator.compileFilter(context, filter)
    const order = this.translator.compileSort(context, options?.sort)
    // `limit: 0` is "no limit", as in the Mongo driver (the kanban reads everything).
    let limit = ''
    if (options?.limit) limit = `LIMIT ${Number(options.limit)}`
    let offset = ''
    if (options?.skip) offset = `OFFSET ${Number(options.skip)}`

    return [
      `SELECT ${selects.join(', ')} FROM ${this.table()} t`,
      `WHERE ${where}`,
      order,
      limit,
      offset,
    ]
      .filter((part) => part.length > 0)
      .join(' ')
  }

  find(filter: Document = {}, options?: RowFindOptions): RowFindResult {
    return {
      toArray: async (): Promise<WithId<Document>[]> => {
        const context = this.context()
        const sql = this.selectSql(filter, options, context)
        const rows = await this.run(sql, context.params.values)
        return rows.map((row) => this.fromRow(row))
      },
    }
  }

  async findOne(
    filter: Document = {},
    options?: RowFindOptions,
  ): Promise<WithId<Document> | null> {
    const [row] = await this.find(filter, { ...options, limit: 1 }).toArray()
    return row ?? null
  }

  async countDocuments(filter: Document = {}): Promise<number> {
    const context = this.context()
    const where = this.translator.compileFilter(context, filter)
    const [row] = await this.run<{ total: number }>(
      `SELECT count(*)::int AS total FROM ${this.table()} t WHERE ${where}`,
      context.params.values,
    )
    return row?.total ?? 0
  }

  async distinct(key: string, filter: Document = {}): Promise<unknown[]> {
    const found = this.columnMap.columnAt(this.shape, key)
    // A silent empty was a wrong answer: Mongo returns the values of a
    // group field, and the client could not tell "no value" from "not supported".
    if (!found) throw PostgresSql.pgUnsupportedPath(`distinct em ${key}`)
    if (found.group)
      throw PostgresSql.pgUnsupportedPath(`distinct em campo de grupo ${key}`)
    const context = this.context()
    const where = this.translator.compileFilter(context, filter)
    const column = PostgresSql.quote(found.column.name)
    let sql = `SELECT DISTINCT t.${column} AS value FROM ${this.table()} t WHERE ${where}`
    if (found.column.list) {
      sql =
        `SELECT DISTINCT x AS value FROM ${this.table()} t, unnest(t.${column}) AS x ` +
        `WHERE ${where}`
    }
    const rows = await this.run<{ value: unknown }>(sql, context.params.values)
    return rows.map((row) => row.value).filter((value) => value !== null)
  }

  // ── Write ─────────────────────────────────────────────

  /** The child rows of a group, rewritten whole for the parent. */
  private async writeGroup(
    client: Queryable,
    parentId: string,
    group: GroupShape,
    items: unknown,
  ): Promise<void> {
    const table = PostgresSql.qualified(this.schema(), group.table)
    await this.run(
      `DELETE FROM ${table} WHERE "_parent" = $1`,
      [parentId],
      client,
    )
    if (!Array.isArray(items)) return

    let position = 0
    for (const item of items) {
      if (!ModelCast.isPlainObject(item)) continue
      const now = new Date()
      const names = ['"_id"', '"_parent"', '"_position"']
      const values: unknown[] = [
        Params.toSqlValue(item._id ?? new ObjectId()),
        parentId,
        position,
      ]
      for (const column of group.columns) {
        let value = item[column.name]
        if (column.name === 'createdAt' || column.name === 'updatedAt')
          value = value ?? now
        if (value === undefined) continue
        names.push(PostgresSql.quote(column.name))
        values.push(this.columnValue(column, value))
      }
      await this.insertRow(client, table, names, values)
      position += 1
    }
  }

  /** A single-row `INSERT`: columns already quoted and values in the same order. */
  private async insertRow(
    client: Queryable,
    table: string,
    names: string[],
    values: unknown[],
  ): Promise<void> {
    const placeholders = values.map((_, index) => `$${index + 1}`)
    await this.run(
      `INSERT INTO ${table} (${names.join(', ')}) VALUES (${placeholders.join(', ')})`,
      values,
      client,
    )
  }

  /** `INSERT` of an already prepared document, with the children. Returns the id. */
  private async insertPrepared(
    client: Queryable,
    prepared: Document,
  ): Promise<ObjectId> {
    const id: unknown = prepared._id ?? new ObjectId()
    const names = ['"_id"']
    const values: unknown[] = [Params.toSqlValue(id)]
    for (const column of this.shape.columns) {
      const value: unknown = prepared[column.name]
      if (value === undefined) continue
      names.push(PostgresSql.quote(column.name))
      values.push(this.columnValue(column, value))
    }
    await this.insertRow(client, this.table(), names, values)
    for (const group of this.shape.groups) {
      const items: unknown = prepared[group.path]
      if (items === undefined) continue
      await this.writeGroup(client, String(id), group, items)
    }
    if (id instanceof ObjectId) return id
    return new ObjectId(String(id))
  }

  async insertOne(doc: Document): Promise<RowInsertOneResult> {
    const prepared = this.prepare(doc)
    const insertedId = await this.transact((client) =>
      this.insertPrepared(client, prepared),
    )
    return { insertedId }
  }

  /**
   * `ordered: false`, as on Mongo: each failing operation is rolled back
   * alone (SAVEPOINT) and the others go on; at the end, if any failed, the
   * first failure is thrown — after committing what passed. Without the
   * option, the first failure aborts the whole batch.
   */
  private async eachOperation<T>(
    client: Queryable,
    items: readonly T[],
    ordered: boolean,
    run: (item: T, index: number) => Promise<void>,
  ): Promise<unknown> {
    let firstError: unknown = null
    for (const [index, item] of items.entries()) {
      if (ordered) {
        await run(item, index)
        continue
      }
      await this.run('SAVEPOINT op', [], client)
      try {
        await run(item, index)
        await this.run('RELEASE SAVEPOINT op', [], client)
      } catch (error) {
        await this.run('ROLLBACK TO SAVEPOINT op', [], client)
        if (firstError === null) firstError = error
      }
    }
    return firstError
  }

  /** The first failure of the batch, thrown after committing what passed. */
  private rethrow(failed: unknown): void {
    if (failed === null) return
    if (failed instanceof Error) throw failed
    throw new Error('Falha no lote do Postgres', { cause: failed })
  }

  async insertMany(
    docs: Document[],
    options?: RowBulkWriteOptions,
  ): Promise<RowInsertManyResult> {
    const insertedIds: Record<number, ObjectId> = {}
    // ponytail: one INSERT per document, in the same transaction; `COPY` or
    // `INSERT ... VALUES (...), (...)` if the test data generator gets heavy.
    const failed = await this.transact((client) =>
      this.eachOperation(
        client,
        docs,
        options?.ordered !== false,
        async (doc, index) => {
          insertedIds[index] = await this.insertPrepared(
            client,
            this.prepare(doc),
          )
        },
      ),
    )
    this.rethrow(failed)
    return { insertedCount: Object.keys(insertedIds).length, insertedIds }
  }

  /**
   * The `UPDATE` of whoever matches the filter (`one` limits to one row). Returns the
   * touched ids; the group children are rewritten afterwards, by id.
   */
  private async updateRows(
    client: Queryable,
    filter: Document,
    update: Document,
    one: boolean,
  ): Promise<string[]> {
    // The same path as the `ScopedCollection` `touch`: cast, implicit `$set`,
    // `strict` and validation. Without this, the key outside the shape that
    // Mongo discards reached the translator raw and became a 500.
    const normalized = ModelUpdate.normalizeUpdate(this.fields, update, {
      strict: this.definition.strict !== false,
      touchSubdocuments: this.definition.touchSubdocuments !== false,
    })
    if (Array.isArray(normalized))
      throw PostgresSql.pgUnsupportedOperator('update em pipeline')
    const context = this.context()
    const compiled = this.translator.compileUpdate(context, normalized)
    const where = this.translator.compileFilter(context, filter)
    const assignments = [...compiled.assignments, '"updatedAt" = now()']

    let target = `WHERE ${where}`
    // `FOR UPDATE` makes a concurrent writer wait and then re-check the filter on the row it
    // changed: without it the subquery kept the stale match and two compare-and-set
    // writes (the votes of one user, #242) both passed, as Mongo's single `findOneAndUpdate` never does.
    if (one)
      target = `WHERE "_id" IN (SELECT "_id" FROM ${this.table()} t WHERE ${where} LIMIT 1 FOR UPDATE)`
    // Without `LIMIT` the filter alias `t` must exist in the UPDATE.
    let sql = `UPDATE ${this.table()} t SET ${assignments.join(', ')} ${target} RETURNING "_id"`
    if (one)
      sql = `UPDATE ${this.table()} SET ${assignments.join(', ')} ${target} RETURNING "_id"`

    const rows = await this.run<{ _id: string }>(
      sql,
      context.params.values,
      client,
    )
    const ids = rows.map((row) => row._id)

    for (const { group, items } of compiled.groups) {
      // The same array in more than one parent: the item `_id` is the primary key of the
      // child, so each parent beyond the first gets items with a new id.
      let first = true
      for (const id of ids) {
        let own = items
        if (!first && Array.isArray(items))
          own = items.map((item: unknown) => {
            if (!ModelCast.isPlainObject(item)) return item
            const { _id: _dropped, ...rest } = item
            return rest
          })
        await this.writeGroup(client, id, group, own)
        first = false
      }
    }
    return ids
  }

  /** The new document of an upsert: the filter equalities, the `$set` and the `$setOnInsert`. */
  private upsertDocument(filter: Document, update: Document): Document {
    const doc: Document = this.translator.equalitiesOf(filter)
    let operators: Document = update
    if (!Object.keys(update).some((key) => key.startsWith('$')))
      operators = { $set: update }
    // `$set: { x: undefined }` is "do not touch" (Mongo `ignoreUndefined`).
    for (const operator of ['$set', '$setOnInsert']) {
      const operand: unknown = operators[operator]
      if (!ModelCast.isPlainObject(operand)) continue
      for (const [path, value] of Object.entries(operand))
        if (value === undefined) delete operand[path]
    }
    for (const operator of ['$set', '$setOnInsert']) {
      const operand: unknown = operators[operator]
      if (!ModelCast.isPlainObject(operand)) continue
      for (const [path, value] of Object.entries(operand))
        this.translator.setPath(doc, path, value)
    }
    return doc
  }

  private async updateWithUpsert(
    filter: Document,
    update: Document,
    options: RowUpdateOptions | undefined,
    one: boolean,
  ): Promise<{ result: RowUpdateResult; ids: string[] }> {
    return this.transact(async (client) => {
      const ids = await this.updateRows(client, filter, update, one)
      if (ids.length > 0 || !options?.upsert) {
        return {
          ids,
          result: {
            matchedCount: ids.length,
            modifiedCount: ids.length,
            upsertedCount: 0,
            upsertedId: null,
          },
        }
      }
      const insertedId = await this.insertPrepared(
        client,
        this.prepare(this.upsertDocument(filter, update)),
      )
      return {
        ids: [insertedId.toHexString()],
        result: {
          matchedCount: 0,
          modifiedCount: 0,
          upsertedCount: 1,
          upsertedId: insertedId,
        },
      }
    })
  }

  async updateOne(
    filter: Document,
    update: Document,
    options?: RowUpdateOptions,
  ): Promise<RowUpdateResult> {
    const { result } = await this.updateWithUpsert(
      filter,
      update,
      options,
      true,
    )
    return result
  }

  async updateMany(
    filter: Document,
    update: Document,
    options?: RowUpdateOptions,
  ): Promise<RowUpdateResult> {
    const { result } = await this.updateWithUpsert(
      filter,
      update,
      options,
      false,
    )
    return result
  }

  private async deleteRowsWith(
    client: Queryable,
    filter: Document,
    one: boolean,
  ): Promise<Document[]> {
    const context = this.context()
    const where = this.translator.compileFilter(context, filter)
    let sql = `DELETE FROM ${this.table()} t WHERE ${where} RETURNING *`
    if (one)
      sql =
        `DELETE FROM ${this.table()} WHERE "_id" IN ` +
        `(SELECT "_id" FROM ${this.table()} t WHERE ${where} LIMIT 1) RETURNING *`
    return this.run(sql, context.params.values, client)
  }

  private deleteRows(filter: Document, one: boolean): Promise<Document[]> {
    return this.deleteRowsWith(
      TransactionScope.queryableOf(this.pool),
      filter,
      one,
    )
  }

  async deleteOne(filter: Document): Promise<RowDeleteResult> {
    const rows = await this.deleteRows(filter, true)
    return { deletedCount: rows.length }
  }

  async deleteMany(filter: Document = {}): Promise<RowDeleteResult> {
    const rows = await this.deleteRows(filter, false)
    return { deletedCount: rows.length }
  }

  async findOneAndUpdate(
    filter: Document,
    update: Document,
    options: RowFindOneAndUpdateOptions = {},
  ): Promise<WithId<Document> | null> {
    const { ids } = await this.updateWithUpsert(filter, update, options, true)
    const [id] = ids
    if (!id) return null
    // `returnDocument: 'after'`, like `ScopedCollection`: reads the touched row
    // by id — the filter may no longer match after the update.
    return this.findOne({ _id: id }, { projection: options.projection })
  }

  async findOneAndDelete(filter: Document): Promise<WithId<Document> | null> {
    // `RETURNING *` does not bring the children: reads the whole document (with the
    // groups) and deletes by id, in the same transaction — Mongo returns the full
    // doc, and whoever deletes a kanban card reads its comments.
    return this.transact(async (client) => {
      const context = this.context()
      const sql = this.selectSql(filter, { limit: 1 }, context)
      const [row] = await this.run(sql, context.params.values, client)
      if (!row) return null
      await this.run(
        `DELETE FROM ${this.table()} WHERE "_id" = $1`,
        [row._id],
        client,
      )
      return this.fromRow(row)
    })
  }

  private async applyOperation(
    client: Queryable,
    operation: RowBulkOperation,
    result: RowBulkWriteResult,
  ): Promise<void> {
    if ('insertOne' in operation) {
      await this.insertPrepared(
        client,
        this.prepare(operation.insertOne.document),
      )
      result.insertedCount += 1
      return
    }
    if ('updateOne' in operation || 'updateMany' in operation) {
      let spec: UpdateOneModel<Document> | UpdateManyModel<Document>
      let one = false
      if ('updateOne' in operation) {
        spec = operation.updateOne
        one = true
      } else {
        spec = operation.updateMany
      }
      if (Array.isArray(spec.update))
        throw new Error(
          'bulkWrite: update em pipeline nao e suportado no Postgres',
        )
      const ids = await this.updateRows(client, spec.filter, spec.update, one)
      result.matchedCount += ids.length
      result.modifiedCount += ids.length
      if (ids.length === 0 && spec.upsert) {
        await this.insertPrepared(
          client,
          this.prepare(this.upsertDocument(spec.filter, spec.update)),
        )
        result.upsertedCount += 1
      }
      return
    }
    if ('deleteOne' in operation) {
      const rows = await this.deleteRowsWith(
        client,
        operation.deleteOne.filter,
        true,
      )
      result.deletedCount += rows.length
      return
    }
    if ('deleteMany' in operation) {
      const rows = await this.deleteRowsWith(
        client,
        operation.deleteMany.filter,
        false,
      )
      result.deletedCount += rows.length
      return
    }
    throw new Error('bulkWrite: operacao fora do contrato RowCollection')
  }

  async bulkWrite(
    operations: RowBulkOperation[],
    options?: RowBulkWriteOptions,
  ): Promise<RowBulkWriteResult> {
    const result: RowBulkWriteResult = {
      insertedCount: 0,
      matchedCount: 0,
      modifiedCount: 0,
      upsertedCount: 0,
      deletedCount: 0,
    }

    // ponytail: one round trip per operation, in the same transaction; `UPDATE ... FROM
    // unnest()` if the kanban reorder goes beyond hundreds of cards.
    const failed = await this.transact((client) =>
      this.eachOperation(
        client,
        operations,
        options?.ordered !== false,
        (operation) => this.applyOperation(client, operation, result),
      ),
    )
    this.rethrow(failed)

    return result
  }
}
