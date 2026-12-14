/// <reference types="vite/client" />
import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeAll, describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import RowQueryService from '#services/row-query/row-query.service'
import { provide, useContainer } from '#tests/di-fixtures'

/**
 * The hidden field cut was a **response** cut, never a predicate one.
 *
 * `hiddenSlugs` + `project` erased the key from the JSON after the query, so
 * `?<slug-oculto>=a` kept becoming an unanchored `{$regex: 'a'}` and
 * `?order-<slug-oculto>=asc` kept sorting. Each request returned one
 * bit through `meta.total`: a character-by-character extraction oracle, reachable
 * by an anonymous user on a table with a PUBLIC binding.
 *
 * The listing (`findMany`) and the `count` build the filter through the same
 * `scopedFilter`, so both paths cut.
 */

beforeAll(async () => {
  await useContainer()
})

function makeQuery(): RowQueryService {
  return configureServiceTest({
    service: RowQueryService,
    mocks: [provide(RowRepository, new RowMemoryRepository())],
  })
}

const VISIBLE = FieldFactory.makeTextShortField({ slug: 'nome' })
const HIDDEN = FieldFactory.makeTextShortField({ slug: 'salario' })

const TABLE = TableFactory.makeTable({
  slug: 'colaboradores',
  fields: [VISIBLE, HIDDEN],
  groups: [],
})

describe('row-query > a hidden field leaves the predicate, not only the response', () => {
  it('the filter and the order are built without the hidden field', async () => {
    const query = makeQuery()
    const hidden = new Set(['salario'])
    const rawFilters = { salario: 'a', nome: 'b', 'order-salario': 'asc' }

    const filter = await query.scopedFilter(TABLE, { rawFilters, hidden })
    const sort = query.sortFor(TABLE, rawFilters, hidden)

    expect(JSON.stringify(filter)).toContain('nome')
    expect(JSON.stringify(filter)).not.toContain('salario')
    expect(sort).not.toHaveProperty('salario')
  })

  it('without a hidden field the field filters and sorts', async () => {
    const query = makeQuery()
    const rawFilters = { salario: 'a', 'order-salario': 'asc' }

    const filter = await query.scopedFilter(TABLE, { rawFilters })
    const sort = query.sortFor(TABLE, rawFilters)

    expect(JSON.stringify(filter)).toContain('salario')
    expect(sort).toHaveProperty('salario', 1)
  })
})

const DEPENDENTS = FieldFactory.makeFieldGroupField('dependentes')
const GROUPED_TABLE = TableFactory.makeTable({
  slug: 'colaboradores',
  fields: [VISIBLE, DEPENDENTS],
  groups: [
    {
      slug: 'dependentes',
      name: 'Dependentes',
      fields: [
        FieldFactory.makeTextShortField({ slug: 'nome' }),
        FieldFactory.makeTextShortField({ slug: 'salario' }),
      ],
      _schema: {},
    },
  ],
})

/**
 * A group subfield hidden by its binding comes in the hidden set as
 * `<groupFieldSlug>.<subfieldSlug>` and leaves the groups the builder gets.
 */
describe('row-query > hidden group subfield leaves the predicate', () => {
  it('the groups keep only the visible subfields', () => {
    const groups = makeQuery().queryableGroups(
      GROUPED_TABLE,
      new Set(['dependentes.salario']),
    )

    expect(
      (groups ?? []).flatMap((group) =>
        group.fields.map((field) => `${group.slug}.${field.slug}`),
      ),
    ).toEqual(['dependentes.nome'])
  })

  it('the filter leaves the hidden subfield out', async () => {
    const filter = await makeQuery().scopedFilter(GROUPED_TABLE, {
      rawFilters: { 'dependentes-salario': '5' },
      hidden: new Set(['dependentes.salario']),
    })

    expect(JSON.stringify(filter)).not.toContain('salario')
  })
})
