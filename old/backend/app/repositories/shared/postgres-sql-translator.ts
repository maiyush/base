import type { Document } from 'mongodb'
import { ObjectId } from 'mongodb'

import { ModelCast } from '#repositories/shared/model-cast'
import { PostgresSql } from '#repositories/shared/postgres'
import type {
  ColumnSpec,
  GroupShape,
  TableShape,
} from '#repositories/shared/postgres-column-map'
import type { PostgresColumnMap } from '#repositories/shared/postgres-column-map'
/** The positional parameters of a query (`$1`, `$2`...). */
export class Params {
  readonly values: unknown[] = []

  /** Registers the value and returns its `$n`. */
  add(value: unknown): string {
    this.values.push(Params.toSqlValue(value))
    return `$${this.values.length}`
  }

  /**
   * The value ready to become JSON: `ObjectId` becomes text at any
   * depth, `Date` stays (`JSON.stringify` serializes it as ISO).
   */
  static toJsonReady(value: unknown): unknown {
    if (value === undefined) return null
    if (value instanceof ObjectId) return value.toHexString()
    if (value instanceof Date) return value
    if (Array.isArray(value))
      return value.map((item) => Params.toJsonReady(item))
    if (ModelCast.isPlainObject(value)) {
      const out: Record<string, unknown> = {}
      for (const [key, item] of Object.entries(value))
        out[key] = Params.toJsonReady(item)
      return out
    }
    return value
  }

  /** The value as `pg` sends it: `ObjectId` becomes text, object becomes JSON (once). */
  static toSqlValue(value: unknown): unknown {
    if (value === undefined) return null
    if (value instanceof ObjectId) return value.toHexString()
    if (value instanceof Date) return value
    if (Array.isArray(value))
      return value.map((item) => Params.toSqlValue(item))
    if (ModelCast.isPlainObject(value))
      return JSON.stringify(Params.toJsonReady(value))
    return value
  }
}

const LOGICAL = new Set(['$and', '$or', '$nor'])

const COMPARISON: Record<string, string> = {
  $gt: '>',
  $gte: '>=',
  $lt: '<',
  $lte: '<=',
}

export type FilterContext = {
  schema: string
  shape: TableShape
  /** Table alias in the query (`t`). */
  alias: string
  params: Params
}

/** What each filter operator receives to build its condition. */
type FilterOperatorInput = {
  context: FilterContext
  expression: string
  column: ColumnSpec | null
  operator: string
  operand: unknown
  options: unknown
}

type FilterOperator = (input: FilterOperatorInput) => string
/**
 * The operator with the sides swapped: `a > b` is `b < a`. It is what lets us write
 * "some list item is greater than the value" as `valor < ANY(lista)`.
 */
const MIRRORED_COMPARISON: Record<string, string> = {
  $gt: '<',
  $gte: '<=',
  $lt: '>',
  $lte: '>=',
}

/** The operators that, over a list of subdocuments, Mongo reads as "no item". */
const NEGATIVE = new Set(['$ne', '$nin', '$not'])

export type CompiledUpdate = {
  /** `SET a = $1, b = $2` — without `updatedAt`, which the caller adds. */
  assignments: string[]
  /** Groups to rewrite whole in the child table (`$set` of the array). */
  groups: Array<{ group: GroupShape; items: unknown }>
  /** What only goes into the new document of an upsert. */
  onInsert: Document
}

/** What each update operator receives to build the assignment. */
type UpdateOperatorInput = {
  params: Params
  column: ColumnSpec
  /** The column already quoted. */
  target: string
  path: string
  value: unknown
}

/** The `coluna = ...` assignment, or `null` when the operator does not touch it. */
type UpdateOperator = (input: UpdateOperatorInput) => string | null

/**
 * From `QueryFilter`/`UpdateOperators` (the Mongo grammar the domain already
 * speaks) to parameterized SQL over the relational shape of the table. Pure —
 * it generates text and the parameter list, never executes.
 *
 * The rule that applies to everything here: **an operator outside the list throws**. What
 * Mongo would accept and this translator does not know becomes an error right away, and never
 * a filter that silently passes returning more than it should.
 *
 * A path the shape does not declare is `NULL`: that is what an absent key in the
 * Mongo document means (`{ trashed: { $ne: true } }` still matches
 * everything in a table that never had `trashed`).
 *
 * Concrete service, no contract: it does no I/O (`solid.md`, "Quando criar
 * contrato").
 */
export class PostgresSqlTranslator {
  constructor(private readonly columnMap: PostgresColumnMap) {}

  /** The array type for an `$in` over the column. */
  private arrayType(column: ColumnSpec | null): string {
    if (!column) return 'text[]'
    if (column.list) return column.type
    if (column.type === 'jsonb') return 'text[]'
    return `${column.type}[]`
  }

  /** The SQL expression of a path: the column, the jsonb field, or `NULL`. */
  private pathExpression(
    context: FilterContext,
    path: string,
  ): {
    expression: string
    column: ColumnSpec | null
    group: GroupShape | null
  } {
    const found = this.columnMap.columnAt(context.shape, path)
    if (found && !found.group) {
      return {
        expression: `${context.alias}.${PostgresSql.quote(found.column.name)}`,
        column: found.column,
        group: null,
      }
    }
    if (found?.group) {
      return {
        expression: `g.${PostgresSql.quote(found.column.name)}`,
        column: found.column,
        group: found.group,
      }
    }

    // `_source.sourceId`: a field inside an object jsonb.
    const [head = '', ...rest] = path.split('.')
    const holder = this.columnMap.columnAt(context.shape, head)
    if (
      holder &&
      !holder.group &&
      holder.column.type === 'jsonb' &&
      rest.length > 0
    ) {
      const keys = rest.map((key) => `'${key.replace(/'/g, "''")}'`).join(',')
      return {
        expression: `(${context.alias}.${PostgresSql.quote(holder.column.name)} #>> ARRAY[${keys}])`,
        column: null,
        group: null,
      }
    }

    return { expression: 'NULL::text', column: null, group: null }
  }

  private equality(
    context: FilterContext,
    expression: string,
    column: ColumnSpec | null,
    value: unknown,
  ): string {
    if (value === null || value === undefined) return `${expression} IS NULL`
    if (column?.list) {
      if (Array.isArray(value))
        return `${expression} = ${context.params.add(value)}::${column.type}`
      return `${context.params.add(value)} = ANY(${expression})`
    }
    if (column?.type === 'jsonb')
      return `${expression} = ${context.params.add(value)}::jsonb`
    return `${expression} = ${context.params.add(value)}`
  }

  /**
   * The items of an `$in`/`$nin` as Mongo reads them: `null` matches the null/absent
   * field (`= ANY` never matches NULL, so it becomes a separate `IS NULL`); an
   * empty list matches the empty-list column (`{ $in: [null, '', []] }` is the
   * "is empty" of cascading filters); the rest is `= ANY`/`&&`.
   */
  private membership(
    context: FilterContext,
    expression: string,
    column: ColumnSpec | null,
    operand: unknown[],
  ): { positive: string | null; withNull: boolean } {
    const { params } = context
    const clauses: string[] = []
    const scalars: unknown[] = []
    let withNull = false
    let withEmptyList = false
    for (const item of operand) {
      if (item === null || item === undefined) withNull = true
      else if (Array.isArray(item)) withEmptyList ||= item.length === 0
      else scalars.push(item)
    }
    if (scalars.length > 0) {
      const list = `${params.add(scalars)}::${this.arrayType(column)}`
      if (column?.list) clauses.push(`${expression} && ${list}`)
      else clauses.push(`${expression} = ANY(${list})`)
    }
    if (withEmptyList && column?.list)
      clauses.push(`${expression} = '{}'::${column.type}`)
    let positive: string | null = null
    if (clauses.length === 1) positive = clauses[0] ?? null
    if (clauses.length > 1) positive = `(${clauses.join(' OR ')})`
    return { positive, withNull }
  }

  /**
   * `$gt`/`$gte`/`$lt`/`$lte`: the symbol comes from `COMPARISON`.
   *
   * On a list column Mongo matches when **some** item passes the comparison.
   * Comparing the whole array with the value was a type error on Postgres (or an
   * array comparison that is not Mongo's). `valor < ANY(lista)` is "some
   * item is greater than the value".
   */
  private comparison({
    context,
    expression,
    column,
    operator,
    operand,
  }: FilterOperatorInput): string {
    const value = context.params.add(operand)
    if (column?.list && !Array.isArray(operand))
      return `${value} ${MIRRORED_COMPARISON[operator]} ANY(${expression})`
    return `${expression} ${COMPARISON[operator]} ${value}`
  }

  /**
   * One translator per `QueryFilter` operator. An operator not here has no
   * translation and falls into `pgUnsupportedOperator` of `operatorCondition`.
   */
  private readonly filterOperators: Record<string, FilterOperator> = {
    $eq: ({ context, expression, column, operand }) =>
      this.equality(context, expression, column, operand),
    $ne: ({ context, expression, column, operand }) => {
      const { params } = context
      if (operand === null || operand === undefined)
        return `${expression} IS NOT NULL`
      if (column?.list && !Array.isArray(operand))
        return `(${expression} IS NULL OR NOT (${params.add(operand)} = ANY(${expression})))`
      return `${expression} IS DISTINCT FROM ${params.add(operand)}`
    },
    $in: ({ context, expression, column, operand }) => {
      if (!Array.isArray(operand))
        throw new Error('Operador $in exige uma lista')
      const { positive, withNull } = this.membership(
        context,
        expression,
        column,
        operand,
      )
      const parts: string[] = []
      if (positive) parts.push(positive)
      if (withNull) parts.push(`${expression} IS NULL`)
      if (parts.length === 0) return 'FALSE'
      const [only] = parts
      if (parts.length === 1 && only) return only
      return `(${parts.join(' OR ')})`
    },
    $nin: ({ context, expression, column, operand }) => {
      if (!Array.isArray(operand))
        throw new Error('Operador $nin exige uma lista')
      const { positive, withNull } = this.membership(
        context,
        expression,
        column,
        operand,
      )
      // Null/absent only comes out when `null` is in the list, as on Mongo; without
      // it, it passes (`NOT (NULL = ANY(...))` would be UNKNOWN, hence the OR).
      if (withNull) {
        if (!positive) return `${expression} IS NOT NULL`
        return `(${expression} IS NOT NULL AND NOT (${positive}))`
      }
      if (!positive) return 'TRUE'
      return `(${expression} IS NULL OR NOT (${positive}))`
    },
    $gt: (input) => this.comparison(input),
    $gte: (input) => this.comparison(input),
    $lt: (input) => this.comparison(input),
    $lte: (input) => this.comparison(input),
    $regex: ({ context, expression, column, operand, options }) => {
      let pattern = operand
      let flags = ''
      if (operand instanceof RegExp) {
        pattern = operand.source
        flags = operand.flags
      }
      if (typeof options === 'string') flags += options
      // Only `i` has a translator; `m`, `s` and `x` would silently change the match.
      const unknownFlag = [...flags].find((flag) => flag !== 'i')
      if (unknownFlag)
        throw PostgresSql.pgUnsupportedOperator(
          `$regex com flag ${unknownFlag}`,
        )
      let match = '~'
      if (flags.includes('i')) match = '~*'
      const placeholder = context.params.add(String(pattern))
      // List: matches if **some** item matches, as Mongo does with arrays.
      if (column?.list)
        return `EXISTS (SELECT 1 FROM unnest(${expression}) AS x WHERE x::text ${match} ${placeholder})`
      return `${expression}::text ${match} ${placeholder}`
    },
    // Consumed together with `$regex`.
    $options: () => 'TRUE',
    $not: ({ context, expression, column, operand }) => {
      // `$not` also matches whoever lacks the field (SQL NULL matches
      // nothing), hence the `IS NULL OR`. Accepts a regex or an operator object.
      let inner: string
      if (operand instanceof RegExp) {
        inner = this.operatorCondition(
          context,
          expression,
          column,
          '$regex',
          operand,
          undefined,
        )
      } else if (ModelCast.isPlainObject(operand)) {
        inner = this.condition(context, expression, column, operand)
      } else {
        throw new Error('Operador $not exige regex ou objeto de operadores')
      }
      return `(${expression} IS NULL OR NOT ${inner})`
    },
    $exists: ({ expression, operand }) => {
      if (operand) return `${expression} IS NOT NULL`
      return `${expression} IS NULL`
    },
  }

  private operatorCondition(
    context: FilterContext,
    expression: string,
    column: ColumnSpec | null,
    operator: string,
    operand: unknown,
    options: unknown,
  ): string {
    // `hasOwn`, not direct indexing: the operator comes from the filter key, and
    // `constructor`/`toString` would find the method inherited from `Object`.
    const translate = this.filterOperators[operator]
    if (!Object.hasOwn(this.filterOperators, operator) || !translate)
      throw PostgresSql.pgUnsupportedOperator(operator)

    return translate({
      context,
      expression,
      column,
      operator,
      operand,
      options,
    })
  }

  private condition(
    context: FilterContext,
    expression: string,
    column: ColumnSpec | null,
    value: unknown,
  ): string {
    if (value instanceof RegExp)
      return this.operatorCondition(
        context,
        expression,
        column,
        '$regex',
        value,
        undefined,
      )
    if (!ModelCast.isPlainObject(value))
      return this.equality(context, expression, column, value)
    const keys = Object.keys(value)
    if (!keys.some((key) => key.startsWith('$'))) {
      // An object literal as value: only makes sense in a jsonb.
      return this.equality(context, expression, column, value)
    }
    const parts = keys.map((operator) =>
      this.operatorCondition(
        context,
        expression,
        column,
        operator,
        value[operator],
        value.$options,
      ),
    )
    return `(${parts.join(' AND ')})`
  }

  /** `WHERE` of a filter. Empty -> `TRUE`. */
  compileFilter(context: FilterContext, filter: Document): string {
    const parts: string[] = []

    for (const [key, value] of Object.entries(filter)) {
      if (LOGICAL.has(key)) {
        if (!Array.isArray(value))
          throw new Error(`Operador ${key} exige uma lista de filtros`)
        const clauses = value.map((clause: unknown) => {
          if (!ModelCast.isPlainObject(clause))
            throw new Error(`Operador ${key} exige uma lista de filtros`)
          return this.compileFilter(context, clause)
        })
        // An empty `$or` is "no alternative": matches nothing. It was ignored and
        // became `TRUE` -- the guard that builds `$or` from the values the
        // user can see, and finds none, released the whole table on
        // Postgres (on Mongo the same filter is refused). Empty `$and`/`$nor`
        // are neutral.
        if (clauses.length === 0) {
          if (key === '$or') parts.push('FALSE')
          continue
        }
        if (key === '$and') parts.push(`(${clauses.join(' AND ')})`)
        if (key === '$or') parts.push(`(${clauses.join(' OR ')})`)
        if (key === '$nor') parts.push(`NOT (${clauses.join(' OR ')})`)
        continue
      }
      if (key.startsWith('$')) throw PostgresSql.pgUnsupportedOperator(key)

      const { expression, column, group } = this.pathExpression(context, key)
      if (!group) {
        parts.push(this.condition(context, expression, column, value))
        continue
      }
      parts.push(
        ...this.groupConditions(context, expression, column, group, value),
      )
    }

    if (parts.length === 0) return 'TRUE'
    return parts.join(' AND ')
  }

  /**
   * `grupo.campo`, operator by operator, as Mongo evaluates a subdocument
   * array: a positive operator matches if **some** item satisfies it
   * (`EXISTS`); `$ne`/`$nin`/`$not`/`$exists: false` match if **no** item
   * satisfies the opposite (`NOT EXISTS`) — including the row with an empty group, which
   * `EXISTS ... AND NOT` left out.
   */
  private groupConditions(
    context: FilterContext,
    expression: string,
    column: ColumnSpec | null,
    group: GroupShape,
    value: unknown,
  ): string[] {
    const exists = (clause: string, negate = false): string => {
      let prefix = 'EXISTS'
      if (negate) prefix = 'NOT EXISTS'
      return (
        `${prefix} (SELECT 1 FROM ${PostgresSql.qualified(context.schema, group.table)} g ` +
        `WHERE g."_parent" = ${context.alias}."_id" AND ${clause})`
      )
    }

    if (!ModelCast.isPlainObject(value) || value instanceof RegExp)
      return [exists(this.condition(context, expression, column, value))]
    const operators = Object.keys(value).filter((key) => key.startsWith('$'))
    if (operators.length === 0)
      return [exists(this.condition(context, expression, column, value))]

    const parts: string[] = []
    for (const operator of operators) {
      if (operator === '$options') continue
      const operand = value[operator]
      if (operator === '$exists' && !operand) {
        parts.push(exists(`${expression} IS NOT NULL`, true))
        continue
      }
      if (NEGATIVE.has(operator)) {
        parts.push(
          exists(
            this.positiveOf(context, expression, column, operator, operand),
            true,
          ),
        )
        continue
      }
      parts.push(
        exists(
          this.operatorCondition(
            context,
            expression,
            column,
            operator,
            operand,
            value.$options,
          ),
        ),
      )
    }
    return parts
  }

  /** The opposite of a negative operator: what "some item" would have to satisfy. */
  private positiveOf(
    context: FilterContext,
    expression: string,
    column: ColumnSpec | null,
    operator: string,
    operand: unknown,
  ): string {
    if (operator === '$ne')
      return this.equality(context, expression, column, operand)
    if (operator === '$nin')
      return this.operatorCondition(
        context,
        expression,
        column,
        '$in',
        operand,
        undefined,
      )
    // `$not`: regex or operator object — its own content is the positive.
    if (operand instanceof RegExp)
      return this.operatorCondition(
        context,
        expression,
        column,
        '$regex',
        operand,
        undefined,
      )
    if (ModelCast.isPlainObject(operand))
      return this.condition(context, expression, column, operand)
    throw new Error('Operador $not exige regex ou objeto de operadores')
  }

  /** `ORDER BY` of a sort `{ col: 1 | -1 | 'asc' | 'desc' }`. Empty -> `''`. */
  compileSort(context: FilterContext, sort: Document | undefined): string {
    if (!sort) return ''
    const parts: string[] = []
    for (const [path, direction] of Object.entries(sort)) {
      const found = this.columnMap.columnAt(context.shape, path)
      // A path the table does not have, or a group field (child table): skipping
      // returned the list without the requested order, and nobody noticed.
      if (!found) throw PostgresSql.pgUnsupportedPath(`sort em ${path}`)
      if (found.group)
        throw PostgresSql.pgUnsupportedPath(`sort em campo de grupo ${path}`)
      // On Mongo null/absent is the smallest value: first in ASC, last in
      // DESC. Postgres does the opposite by default.
      let order = 'ASC NULLS FIRST'
      if (
        direction === -1 ||
        direction === 'desc' ||
        direction === 'descending'
      )
        order = 'DESC NULLS LAST'
      const column = `${context.alias}.${PostgresSql.quote(found.column.name)}`
      // Text sorts case-insensitively, like the driver collation `pt`/strength 2 of
      // Mongo: "cloneProdutos" before "Todos". The raw value breaks ties, so the
      // order between "a" and "A" does not depend on the plan. Numbers (INTEGER/DECIMAL)
      // are already `bigint`/`numeric` columns and sort by number.
      if (found.column.type === 'text' && path !== '_id') {
        parts.push(`lower(${column}) ${order}`)
      }
      parts.push(`${column} ${order}`)
    }
    if (parts.length === 0) return ''
    return `ORDER BY ${parts.join(', ')}`
  }

  /**
   * The columns and groups a projection asks for. Inclusion (`{ a: 1 }`) lists
   * only those (and `_id`); exclusion (`{ a: 0 }`) lists the rest. Without a projection,
   * everything.
   */
  compileProjection(
    shape: TableShape,
    projection: Document | undefined,
  ): { columns: ColumnSpec[]; groups: GroupShape[] } {
    if (!projection || Object.keys(projection).length === 0)
      return { columns: shape.columns, groups: shape.groups }

    const entries = Object.entries(projection).filter(([key]) => key !== '_id')
    const inclusive = entries.some(
      ([, value]) => value !== 0 && value !== false,
    )
    const named = new Set(entries.map(([key]) => key.split('.')[0]))

    if (inclusive) {
      return {
        columns: shape.columns.filter((column) => named.has(column.name)),
        groups: shape.groups.filter((group) => named.has(group.path)),
      }
    }
    return {
      columns: shape.columns.filter((column) => !named.has(column.name)),
      groups: shape.groups.filter((group) => !named.has(group.path)),
    }
  }

  private listOf(column: ColumnSpec, expression: string): string {
    return `${expression}::${column.type}`
  }

  /**
   * `coluna.a.b` when `coluna` is a jsonb of the shape: the column and the rest of the
   * path. `null` for anything else (direct column, group, path that
   * does not exist).
   */
  private jsonbSubpath(
    shape: FilterContext['shape'],
    path: string,
  ): { column: ColumnSpec; keys: string[] } | null {
    if (!path.includes('.')) return null
    if (this.columnMap.columnAt(shape, path)) return null

    const [head, ...keys] = path.split('.')
    if (!head || keys.length === 0) return null
    const found = this.columnMap.columnAt(shape, head)
    if (!found || found.group || found.column.type !== 'jsonb') return null
    return { column: found.column, keys }
  }

  /**
   * One translator per update operator. An operator not here has no translation and
   * falls into `pgUnsupportedOperator` of `compileUpdate`.
   */
  private readonly updateOperators: Record<string, UpdateOperator> = {
    $set: ({ params, column, target, value }) => {
      // `undefined` is "do not touch", like the `ignoreUndefined` of the Mongo
      // driver: the screen payload arrives with an omitted key as undefined.
      if (value === undefined) return null
      if (value === null) return `${target} = NULL`
      if (column.type === 'jsonb')
        return `${target} = ${params.add(value)}::jsonb`
      if (column.list) {
        let items = value
        if (!Array.isArray(items)) items = [items]
        return `${target} = ${this.listOf(column, params.add(items))}`
      }
      return `${target} = ${params.add(value)}`
    },
    $unset: ({ target }) => `${target} = NULL`,
    $inc: ({ params, target, value }) =>
      `${target} = COALESCE(${target}, 0) + ${params.add(value)}`,
    $pull: ({ params, column, target, path, value }) => {
      if (!column.list) throw new Error(`$pull exige coluna de lista: ${path}`)
      let values: unknown[] = [value]
      if (ModelCast.isPlainObject(value) && Array.isArray(value.$in))
        values = value.$in
      else if (ModelCast.isPlainObject(value))
        throw new Error(`$pull so aceita valor ou $in: ${path}`)
      return (
        `${target} = (SELECT COALESCE(array_agg(x ORDER BY o), '{}'::${column.type}) ` +
        `FROM unnest(${target}) WITH ORDINALITY AS u(x, o) WHERE NOT (x = ANY(${this.listOf(column, params.add(values))})))`
      )
    },
    $push: ({ params, column, target, path, value }) => {
      if (!column.list) throw new Error(`$push exige coluna de lista: ${path}`)
      let values: unknown[] = [value]
      if (ModelCast.isPlainObject(value) && Array.isArray(value.$each))
        values = value.$each
      return `${target} = COALESCE(${target}, '{}'::${column.type}) || ${this.listOf(column, params.add(values))}`
    },
    $addToSet: ({ params, column, target, path, value }) => {
      if (!column.list)
        throw new Error(`$addToSet exige coluna de lista: ${path}`)
      let values: unknown[] = [value]
      if (ModelCast.isPlainObject(value) && Array.isArray(value.$each))
        values = value.$each
      // No repeats and **in arrival order**, like Mongo: the
      // `array_agg(DISTINCT x)` sorted the whole list.
      return (
        `${target} = (SELECT COALESCE(array_agg(x ORDER BY o), '{}'::${column.type}) ` +
        `FROM (SELECT DISTINCT ON (x) x, o FROM unnest(COALESCE(${target}, '{}'::${column.type}) || ${this.listOf(column, params.add(values))}) ` +
        `WITH ORDINALITY AS u(x, o) ORDER BY x, o) AS d)`
      )
    },
  }

  /**
   * An update document. `$set`, `$unset`, `$inc`, `$pull`, `$push`,
   * `$addToSet` and `$setOnInsert` (which only applies on upsert). The rest throws.
   * An update without operator is a `$set`, as Mongo understood it around here.
   */
  compileUpdate(context: FilterContext, update: Document): CompiledUpdate {
    const { params, shape } = context
    const out: CompiledUpdate = { assignments: [], groups: [], onInsert: {} }

    let operators: Document = update
    const hasOperator = Object.keys(update).some((key) => key.startsWith('$'))
    if (!hasOperator) operators = { $set: update }

    const columnOrThrow = (path: string): ColumnSpec => {
      const found = this.columnMap.columnAt(shape, path)
      if (!found || found.group)
        throw new Error(`Update num path que a tabela nao tem: ${path}`)
      return found.column
    }

    for (const [operator, operand] of Object.entries(operators)) {
      if (!ModelCast.isPlainObject(operand))
        throw new Error(`Operador de update invalido: ${operator}`)

      for (const [path, value] of Object.entries(operand)) {
        if (operator === '$setOnInsert') {
          out.onInsert[path] = value
          continue
        }

        const group = shape.groups.find((candidate) => candidate.path === path)
        if (group) {
          if (operator !== '$set')
            throw new Error(
              `Grupo so aceita $set (recebeu ${operator}): ${path}`,
            )
          out.groups.push({ group, items: value })
          continue
        }

        // `updatedAt` belongs to the collection (`now()` on every update), as the `touch`
        // of `ScopedCollection` overwrites what the caller sent. Two
        // assignments of the same column in an UPDATE are an error on Postgres.
        if (path === 'updatedAt') continue

        // A path the shape does not declare: `normalizeUpdate` (the row `strict`)
        // already discarded it before reaching here; what remains is a defect, and a defect
        // throws. `$unset` of a column that no longer exists is a no-op, as on Mongo.
        if (operator === '$unset' && !this.columnMap.columnAt(shape, path))
          continue

        // `coluna.sub.caminho` inside a jsonb column: on Mongo it is a subfield
        // `$set`; here it is not a column, and `columnOrThrow` brought the update down
        // with a 500. It becomes `jsonb_set` on the path, creating what is missing.
        const nested = this.jsonbSubpath(shape, path)
        if (nested && operator === '$set') {
          if (value === undefined) continue
          const target = PostgresSql.quote(nested.column.name)
          out.assignments.push(
            `${target} = jsonb_set(COALESCE(${target}, '{}'::jsonb), ` +
              `${params.add(`{${nested.keys.join(',')}}`)}::text[], ` +
              `${params.add(JSON.stringify(value ?? null))}::jsonb, true)`,
          )
          continue
        }

        const column = columnOrThrow(path)
        const target = PostgresSql.quote(column.name)

        // `hasOwn` for the same reason as `operatorCondition`: the key comes from the
        // update, and a method inherited from `Object` is not an operator.
        const assign = this.updateOperators[operator]
        if (!Object.hasOwn(this.updateOperators, operator) || !assign)
          throw PostgresSql.pgUnsupportedOperator(operator)

        const assignment = assign({
          params,
          column,
          target,
          path,
          value,
        })
        if (assignment !== null) out.assignments.push(assignment)
      }
    }

    return out
  }

  /** The `path = valor` pairs of a filter, for the new document of an upsert. */
  equalitiesOf(filter: Document): Document {
    const out: Document = {}
    for (const [key, value] of Object.entries(filter)) {
      if (key.startsWith('$')) continue
      if (
        ModelCast.isPlainObject(value) &&
        Object.keys(value).some((k) => k.startsWith('$'))
      ) {
        if ('$eq' in value) this.setPath(out, key, value.$eq)
        continue
      }
      this.setPath(out, key, value)
    }
    return out
  }

  /** `a.b = v` -> `{ a: { b: v } }`. */
  setPath(target: Document, path: string, value: unknown): void {
    const segments = path.split('.')
    let holder: Document = target
    for (const segment of segments.slice(0, -1)) {
      let next: unknown = holder[segment]
      if (!ModelCast.isPlainObject(next)) {
        next = {}
        holder[segment] = next
      }
      holder = ModelCast.documentOf(next)
    }
    holder[segments.at(-1) ?? ''] = value
  }

  /** A `SELECT` of aliased columns, or `t.*`. */
  selectList(alias: string, columns: ColumnSpec[]): string {
    const names = [
      '"_id"',
      ...columns.map((column) => PostgresSql.quote(column.name)),
    ]
    return names.map((name) => `${alias}.${name}`).join(', ')
  }

  /** The subquery that builds the array of a group's items, in order. */
  groupAggregate(schema: string, alias: string, group: GroupShape): string {
    return (
      `(SELECT COALESCE(jsonb_agg(to_jsonb(g) - '_parent' - '_position' ORDER BY g."_position"), '[]'::jsonb) ` +
      `FROM ${PostgresSql.qualified(schema, group.table)} g WHERE g."_parent" = ${alias}."_id") AS ${PostgresSql.quote(group.path)}`
    )
  }
}
