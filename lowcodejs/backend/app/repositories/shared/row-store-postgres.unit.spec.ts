/// <reference types="vite/client" />
import {
  FIELD_FORMAT,
  FIELD_TYPE,
  FIELD_VALIDATION,
  RELATIONSHIP_ON_DELETE,
} from '@lowcodejs/shared'
import type { TableSchema } from '@lowcodejs/shared'
import { ObjectId } from 'mongodb'
import { describe, expect, it } from 'vitest'

import { PgIdentifier } from '#core/pg-identifier'
import { FieldFactory } from '#database/factories/field.factory'
import { PostgresSql } from '#repositories/shared/postgres'
import { PostgresColumnMap } from '#repositories/shared/postgres-column-map'
import { PostgresDdl } from '#repositories/shared/postgres-ddl'
import type { FilterContext } from '#repositories/shared/postgres-sql-translator'
import {
  PostgresSqlTranslator,
  Params,
} from '#repositories/shared/postgres-sql-translator'
import { ROW_NATIVE_SPECS, RowStore } from '#repositories/shared/row-store'
import { itemAt } from '#tests/item-fixtures'

const columnMap = new PostgresColumnMap()
const ddl = new PostgresDdl()
const translator = new PostgresSqlTranslator(columnMap)

/**
 * What the relational shape and the translator produce, without a database: the type map
 * per field, the indexes and keys, and the SQL of each operator of the
 * `QueryFilter`/`UpdateOperators` grammar the consumers use. An operator outside the
 * list must throw — that is the silent regression this spec exists to
 * catch.
 */
const ORDEM = FieldFactory.makeTextShortField({
  slug: 'ordem',
  format: FIELD_FORMAT.INTEGER,
  showInFilter: true,
})
const EMAIL = FieldFactory.makeTextShortField({
  slug: 'email',
  validations: [{ rule: FIELD_VALIDATION.IS_UNIQUE, config: {} }],
})
const LIST = FieldFactory.makeTextShortField({
  slug: 'lista',
  type: FIELD_TYPE.DROPDOWN,
  multiple: true,
  showInFilter: true,
})
const CUSTOMER = FieldFactory.makeTextShortField({
  slug: 'cliente',
  type: FIELD_TYPE.RELATIONSHIP,
  multiple: false,
  relationship: {
    table: { _id: 'abc', slug: 'clientes' },
    field: { _id: 'def', slug: 'nome' },
    order: 'asc',
    side: 'source',
    mirror: { multiple: true, visible: true },
    onDelete: RELATIONSHIP_ON_DELETE.RESTRICT,
  },
})

const SCHEMA: TableSchema = {
  nome: { type: 'String', required: true },
  ordem: { type: 'String', required: false },
  email: { type: 'String', required: false },
  lista: [{ type: 'String', required: false }],
  quando: { type: 'Date', required: false },
  cliente: { type: 'ObjectId', required: false, ref: 'abc' },
  trashedAt: { type: 'Date', required: false, default: null },
  status: { type: 'String', required: false, default: 'published' },
  itens: [
    {
      type: 'Embedded',
      required: false,
      schema: { descricao: { type: 'String', required: false } },
    },
  ],
}

const SHAPE = columnMap.tableShape({
  slug: 'pedidos',
  fields: { ...ROW_NATIVE_SPECS, ...RowStore.rowFieldSpecs(SCHEMA) },
  tableFields: [ORDEM, EMAIL, LIST, CUSTOMER],
  groups: [{ slug: 'itens', name: 'Itens', fields: [], _schema: {} }],
})

function context(): FilterContext {
  return {
    schema: 'lowcodejs_data',
    shape: SHAPE,
    alias: 't',
    params: new Params(),
  }
}

describe('column-map', () => {
  it('types the column by field: INTEGER becomes bigint, list becomes text[], group becomes a child table', () => {
    expect(columnMap.columnAt(SHAPE, 'nome')?.column.type).toBe('text')
    expect(columnMap.columnAt(SHAPE, 'ordem')?.column.type).toBe('bigint')
    expect(columnMap.columnAt(SHAPE, 'quando')?.column.type).toBe('timestamptz')
    expect(columnMap.columnAt(SHAPE, 'lista')?.column).toMatchObject({
      type: 'text[]',
      list: true,
      index: 'gin',
    })
    expect(columnMap.columnAt(SHAPE, '_source')?.column.type).toBe('jsonb')
    expect(SHAPE.groups.map((group) => group.table)).toEqual(['pedidos__itens'])
    expect(columnMap.columnAt(SHAPE, 'itens.descricao')?.group?.table).toBe(
      'pedidos__itens',
    )
  })

  it('derives index, unique and foreign key', () => {
    expect(columnMap.columnAt(SHAPE, 'ordem')?.column.index).toBe('btree')
    expect(columnMap.columnAt(SHAPE, 'email')?.column.unique).toBe(true)
    expect(columnMap.columnAt(SHAPE, 'trashedAt')?.column.index).toBe('btree')
    expect(columnMap.columnAt(SHAPE, 'cliente')?.column.foreignKey).toEqual({
      table: 'clientes',
      onDelete: 'RESTRICT',
      unique: false,
    })
  })
})

describe('identifiers', () => {
  it('shortens an identifier above 63 bytes with a deterministic hash', () => {
    const long = 'a'.repeat(70)
    expect(PgIdentifier.fit(long)).toHaveLength(63)
    expect(PgIdentifier.fit(long)).toBe(PgIdentifier.fit(long))
    expect(PgIdentifier.fit(long)).not.toBe(PgIdentifier.fit(`${long}b`))
    expect(PostgresSql.quote('ordem-kanban')).toBe('"ordem-kanban"')
  })
})

describe('ddl', () => {
  it('converts the type with USING and refuses empty text', () => {
    expect(
      ddl.alterColumnType('s', 'pedidos', 'ordem', 'text', 'bigint'),
    ).toContain(`USING NULLIF(trim("ordem"), '')::bigint`)
  })

  it('empty list becomes NULL when going back to text, not empty text', () => {
    expect(
      ddl.alterColumnType('s', 'produtos', 'categoria', 'text[]', 'text'),
    ).toContain(`USING NULLIF(array_to_string("categoria", ','), '')`)
  })

  it('partial unique outside the trash and pivot with both FKs cascading', () => {
    const email = columnMap.columnAt(SHAPE, 'email')
    if (!email) throw new Error('SHAPE sem a coluna email')
    const unique = ddl.createUniqueIndex('s', 'pedidos', email.column, {
      hasStatus: true,
    })
    expect(unique).toContain('WHERE "trashedAt" IS NULL')
    // Draft outside the unique, like the validation.
    expect(unique).toContain(`"status" IS DISTINCT FROM 'draft'`)
    const [pivot] = ddl.createPivot('s', '65f0c0ffee0000000000abcd', 'a', 'b')
    expect(pivot).toContain('"_rel_65f0c0ffee0000000000abcd"')
    expect(pivot).toContain('REFERENCES "s"."a"("_id") ON DELETE CASCADE')
    expect(pivot).toContain('UNIQUE ("sourceId", "targetId")')
  })
})

describe('sql-translator: filtro', () => {
  it('translates equality, $ne, $in, range and regex', () => {
    const ctx = context()
    const sql = translator.compileFilter(ctx, {
      nome: 'x',
      trashedAt: null,
      status: { $ne: 'trashed' },
      quando: { $gte: new Date('2026-01-01'), $lte: new Date('2026-12-31') },
      ordem: { $in: ['1', '2'] },
      email: { $regex: 'jo', $options: 'i' },
    })
    expect(sql).toContain('t."nome" = $1')
    expect(sql).toContain('t."trashedAt" IS NULL')
    expect(sql).toContain('t."status" IS DISTINCT FROM $2')
    expect(sql).toContain('t."quando" >= $3 AND t."quando" <= $4')
    expect(sql).toContain('t."ordem" = ANY($5::bigint[])')
    expect(sql).toContain('t."email"::text ~* $6')
    expect(ctx.params.values).toHaveLength(6)
  })

  it('list uses && and = ANY; absent key is NULL; ObjectId becomes text', () => {
    const ctx = context()
    const id = new ObjectId()
    const sql = translator.compileFilter(ctx, {
      lista: { $in: ['a'] },
      trashed: { $ne: true },
      _id: { $nin: [id] },
    })
    expect(sql).toContain('t."lista" && $1::text[]')
    expect(sql).toContain('NULL::text IS DISTINCT FROM $2')
    expect(sql).toContain(
      '(t."_id" IS NULL OR NOT (t."_id" = ANY($3::text[])))',
    )
    expect(ctx.params.values[2]).toEqual([id.toHexString()])
  })

  it('$and/$or and the group path become EXISTS on the child', () => {
    const ctx = context()
    const sql = translator.compileFilter(ctx, {
      $and: [
        { nome: 'a' },
        { $or: [{ 'itens.descricao': { $regex: 'x' } }, { nome: 'b' }] },
      ],
    })
    expect(sql).toContain(
      'EXISTS (SELECT 1 FROM "lowcodejs_data"."pedidos__itens" g',
    )
    expect(sql).toContain('g."descricao"::text ~ $2')
  })

  it('$in and $nin with null: match and exclude the empty field, like Mongo', () => {
    const ctx = context()
    const sql = translator.compileFilter(ctx, {
      nome: { $in: ['a', null] },
      email: { $nin: ['x', null] },
      status: { $nin: ['trashed'] },
    })
    expect(sql).toContain('(t."nome" = ANY($1::text[]) OR t."nome" IS NULL)')
    // `[]` in the list matches the empty-list column — the "is empty" of the cascade.
    const empty = translator.compileFilter(context(), {
      lista: { $in: [null, '', []] },
    })
    expect(empty).toContain(`t."lista" = '{}'::text[]`)
    expect(empty).toContain('t."lista" IS NULL')
    expect(sql).toContain(
      '(t."email" IS NOT NULL AND NOT (t."email" = ANY($2::text[])))',
    )
    expect(sql).toContain(
      '(t."status" IS NULL OR NOT (t."status" = ANY($3::text[])))',
    )
    expect(ctx.params.values[0]).toEqual(['a'])
  })

  it('comparison on a list matches if some item passes, like Mongo', () => {
    const ctx = context()
    const sql = translator.compileFilter(ctx, {
      lista: { $gt: 'm', $lte: 't' },
      nome: { $gt: 'a' },
    })
    // `$1 < ANY(lista)`: some item is greater than 'm'.
    expect(sql).toContain('$1 < ANY(t."lista")')
    expect(sql).toContain('$2 >= ANY(t."lista")')
    // Coluna escalar segue a comparacao direta.
    expect(sql).toContain('t."nome" > $3')
  })

  it('regex on a list matches if some item matches', () => {
    const sql = translator.compileFilter(context(), {
      lista: { $regex: 'a', $options: 'i' },
    })
    expect(sql).toContain(
      'EXISTS (SELECT 1 FROM unnest(t."lista") AS x WHERE x::text ~* $1)',
    )
  })

  it('negative operator on a group path becomes NOT EXISTS, item by item', () => {
    const ctx = context()
    const sql = translator.compileFilter(ctx, {
      'itens.descricao': { $ne: 'x', $regex: 'y' },
    })
    // `$ne`: no item has 'x' (an empty-group row matches); `$regex`: some item matches.
    expect(sql).toContain(
      'NOT EXISTS (SELECT 1 FROM "lowcodejs_data"."pedidos__itens" g WHERE g."_parent" = t."_id" AND g."descricao" = $1)',
    )
    expect(sql).toContain(
      'EXISTS (SELECT 1 FROM "lowcodejs_data"."pedidos__itens" g WHERE g."_parent" = t."_id" AND g."descricao"::text ~ $2)',
    )
    expect(sql).not.toContain('NOT (g."descricao" = ')
    const exists = translator.compileFilter(context(), {
      'itens.descricao': { $exists: false },
    })
    expect(exists).toBe(
      'NOT EXISTS (SELECT 1 FROM "lowcodejs_data"."pedidos__itens" g WHERE g."_parent" = t."_id" AND g."descricao" IS NOT NULL)',
    )
  })

  it('$not also matches the empty field; $nor negates the union; $exists is IS [NOT] NULL', () => {
    const ctx = context()
    const sql = translator.compileFilter(ctx, {
      email: { $not: /jo/i },
      ordem: { $not: { $gt: '5' } },
      $nor: [{ nome: 'a' }, { nome: 'b' }],
      quando: { $exists: true },
      cliente: { $exists: false },
    })
    expect(sql).toContain('(t."email" IS NULL OR NOT t."email"::text ~* $1)')
    expect(sql).toContain('(t."ordem" IS NULL OR NOT (t."ordem" > $2))')
    expect(sql).toContain('NOT (t."nome" = $3 OR t."nome" = $4)')
    expect(sql).toContain('t."quando" IS NOT NULL')
    expect(sql).toContain('t."cliente" IS NULL')
  })

  it('_source.* reads inside the jsonb; empty $in matches nothing', () => {
    const ctx = context()
    const sql = translator.compileFilter(ctx, {
      '_source.sourceId': 'abc',
      '_source.connectionId': { $in: ['c1', 'c2'] },
      lista: { $in: [] },
    })
    expect(sql).toContain(`(t."_source" #>> ARRAY['sourceId']) = $1`)
    expect(sql).toContain(
      `(t."_source" #>> ARRAY['connectionId']) = ANY($2::text[])`,
    )
    // `$in: []` on Mongo matches no document.
    expect(sql).toContain('FALSE')
  })

  it('throws on an unknown operator', () => {
    expect(() =>
      translator.compileFilter(context(), { nome: { $elemMatch: {} } }),
    ).toThrow(
      expect.objectContaining({
        refusal: { kind: 'UNSUPPORTED_OPERATOR', what: '$elemMatch' },
      }),
    )
    expect(() => translator.compileFilter(context(), { $where: 'x' })).toThrow(
      expect.objectContaining({
        refusal: { kind: 'UNSUPPORTED_OPERATOR', what: '$where' },
      }),
    )
  })
})

describe('sql-translator: logicos vazios', () => {
  it('empty $or matches nothing; empty $and and $nor are neutral', () => {
    expect(translator.compileFilter(context(), { $or: [] })).toBe('FALSE')
    expect(translator.compileFilter(context(), { $and: [] })).toBe('TRUE')
    expect(translator.compileFilter(context(), { $nor: [] })).toBe('TRUE')
    // In a composite guard, the empty `$or` closes the whole set.
    expect(
      translator.compileFilter(context(), { nome: 'x', $or: [] }),
    ).toContain('FALSE')
  })
})

describe('sql-translator: dotted $set in jsonb', () => {
  it('becomes jsonb_set on the path, instead of throwing unknown path', () => {
    const jsonb = SHAPE.columns.find((column) => column.type === 'jsonb')
    expect(jsonb).toBeDefined()
    const ctx = context()
    const compiled = translator.compileUpdate(ctx, {
      $set: { [`${jsonb?.name}.meta.visto`]: true },
    })
    expect(compiled.assignments).toHaveLength(1)
    expect(compiled.assignments[0]).toContain('jsonb_set(')
    expect(ctx.params.values).toContain('{meta,visto}')
  })

  it('a dotted path outside a jsonb column keeps throwing', () => {
    expect(() =>
      translator.compileUpdate(context(), { $set: { 'nome.sub': 'x' } }),
    ).toThrow()
  })
})

describe('sql-translator: sort, projection and update', () => {
  it('sorts by column and projects groups; unknown or group path throws instead of vanishing', () => {
    // Null is the smallest value on Mongo: first in ASC, last in DESC.
    expect(
      translator.compileSort(context(), { ordem: 'asc', createdAt: -1 }),
    ).toBe('ORDER BY t."ordem" ASC NULLS FIRST, t."createdAt" DESC NULLS LAST')
    // Text sorts case-insensitively ("cloneProdutos" before "Todos"), with the raw
    // value as tie-breaker; numbers (bigint) follow by the column.
    expect(translator.compileSort(context(), { nome: 'asc' })).toBe(
      'ORDER BY lower(t."nome") ASC NULLS FIRST, t."nome" ASC NULLS FIRST',
    )
    // Skipping the path returned the list without the requested order, silently.
    expect(() =>
      translator.compileSort(context(), { inexistente: -1 }),
    ).toThrow(
      expect.objectContaining({
        refusal: { kind: 'UNSUPPORTED_PATH', what: 'sort em inexistente' },
      }),
    )
    expect(() =>
      translator.compileSort(context(), { 'itens.descricao': 1 }),
    ).toThrow(
      expect.objectContaining({
        refusal: expect.objectContaining({ kind: 'UNSUPPORTED_PATH' }),
      }),
    )
    expect(() =>
      translator.compileFilter(context(), {
        nome: { $regex: 'a', $options: 'm' },
      }),
    ).toThrow(
      expect.objectContaining({
        refusal: { kind: 'UNSUPPORTED_OPERATOR', what: '$regex com flag m' },
      }),
    )
    const projected = translator.compileProjection(SHAPE, {
      nome: 1,
      itens: 1,
    })
    expect(projected.columns.map((column) => column.name)).toEqual(['nome'])
    expect(projected.groups.map((group) => group.path)).toEqual(['itens'])
  })

  it('$set, $pull and $setOnInsert', () => {
    const ctx = context()
    const compiled = translator.compileUpdate(ctx, {
      $set: { nome: 'x', lista: ['a'], itens: [{ descricao: 'd' }] },
      $pull: { lista: { $in: ['b'] } },
      $setOnInsert: { creator: 'u' },
    })
    expect(compiled.assignments[0]).toBe('"nome" = $1')
    expect(compiled.assignments[1]).toBe('"lista" = $2::text[]')
    expect(compiled.assignments[2]).toContain(
      'FROM unnest("lista") WITH ORDINALITY AS u(x, o) WHERE NOT (x = ANY($3::text[]))',
    )
    expect(itemAt(compiled.groups, 0).group.path).toBe('itens')
    expect(compiled.onInsert).toEqual({ creator: 'u' })
  })

  it('$addToSet does not repeat and preserves arrival order; $push concatenates', () => {
    const ctx = context()
    const compiled = translator.compileUpdate(ctx, {
      $addToSet: { lista: { $each: ['a', 'b'] } },
      $push: { lista: 'c' },
    })
    expect(compiled.assignments[0]).toContain('DISTINCT ON (x)')
    expect(compiled.assignments[0]).toContain('array_agg(x ORDER BY o)')
    expect(compiled.assignments[1]).toContain(
      '"lista" = COALESCE("lista", \'{}\'::text[]) || $2::text[]',
    )
  })

  it('$set undefined does not touch; $unset of a column that does not exist is a no-op', () => {
    const compiled = translator.compileUpdate(context(), {
      $set: { nome: undefined, email: 'e' },
      $unset: { fantasma: '' },
    })
    expect(compiled.assignments).toEqual(['"email" = $1'])
  })

  it('$inc adds over null; exclusive projection lists the rest', () => {
    const compiled = translator.compileUpdate(context(), {
      $inc: { ordem: 2 },
    })
    expect(compiled.assignments).toEqual([
      '"ordem" = COALESCE("ordem", 0) + $1',
    ])

    const projected = translator.compileProjection(SHAPE, {
      nome: 0,
      itens: 0,
    })
    const names = projected.columns.map((column) => column.name)
    expect(names).not.toContain('nome')
    expect(names).toContain('email')
    expect(projected.groups).toEqual([])
  })

  it('throws on an update outside the shape or with an unknown operator', () => {
    expect(() =>
      translator.compileUpdate(context(), { $set: { fantasma: 1 } }),
    ).toThrow(/nao tem/)
    expect(() =>
      translator.compileUpdate(context(), { $rename: { nome: 'x' } }),
    ).toThrow(
      expect.objectContaining({
        refusal: { kind: 'UNSUPPORTED_OPERATOR', what: '$rename' },
      }),
    )
  })
})
