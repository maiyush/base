/// <reference types="vite/client" />
import { ROW_FILTER } from '@lowcodejs/shared'
import type { Field, FieldConfigurationRelationship } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeAll, describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { RowRepository } from '#repositories/row/row.repository'
import RowQueryService from '#services/row-query/row-query.service'
import { provide, useContainer } from '#tests/di-fixtures'

/**
 * The "Vazio" option: `?<slug>=__empty__` (date: `?<slug>-empty=1`) asks for
 * the rows without a value in the field, alone or among the selected ids.
 */

beforeAll(async () => {
  await useContainer()
})

const RELATION_CONFIG: FieldConfigurationRelationship = {
  table: { _id: 'tbl-1', slug: 'obra' },
  field: { _id: 'fld-1', slug: 'nome' },
  order: 'asc',
}

class RowsWithLinkFilter extends RowMemoryRepository {
  override async emptyLinkFilter(): Promise<{ _id: { $nin: string[] } }> {
    return { _id: { $nin: ['ligado'] } }
  }

  override async linkFilter(): Promise<{ _id: { $in: string[] } }> {
    return { _id: { $in: ['pai'] } }
  }
}

function makeBuilder(
  rows: RowRepository = new RowMemoryRepository(),
): RowQueryService {
  return configureServiceTest({
    service: RowQueryService,
    mocks: [provide(RowRepository, rows)],
  })
}

const text = FieldFactory.makeTextShortField({ slug: 'nome' })
const date = FieldFactory.makeDateField({ slug: 'prazo' })
const option = FieldFactory.makeDropdownField([], { slug: 'opcao' })
const relation: Field = FieldFactory.makeRelationshipField(RELATION_CONFIG, {
  slug: 'obra',
})
const linkedId = 'a'.repeat(24)

describe('row-query > "Vazio" filter', () => {
  it('text matches null, empty text and empty list', async () => {
    const built = await makeBuilder().build({ nome: ROW_FILTER.EMPTY }, [text])
    expect(built.value).toMatchObject({ nome: { $in: [null, '', []] } })
  })

  it('date with the empty key matches only null', async () => {
    const built = await makeBuilder().build({ 'prazo-empty': '1' }, [date])
    expect(built.value).toMatchObject({ prazo: { $in: [null] } })
  })

  it('a list keeps the selected ids and adds null and empty list', async () => {
    const built = await makeBuilder().build(
      { opcao: `x,${ROW_FILTER.EMPTY}` },
      [option],
    )
    expect(built.value).toMatchObject({ opcao: { $in: ['x', null, []] } })
  })

  it('a relationship stored on the row filters the empty FK', async () => {
    const built = await makeBuilder().build(
      { obra: `${linkedId},${ROW_FILTER.EMPTY}` },
      [relation],
    )
    expect(built.value).toMatchObject({
      obra: { $in: [linkedId, null, []] },
    })
  })

  it('a REVERSE/PIVOT relationship leaves out the linked rows', async () => {
    const built = await makeBuilder(new RowsWithLinkFilter()).build(
      { obra: ROW_FILTER.EMPTY },
      [relation],
    )
    expect(built.value).toEqual({
      $and: [{ trashedAt: null }, { _id: { $nin: ['ligado'] } }],
    })
  })

  it('empty among ids becomes an alternative of the two fragments', async () => {
    const built = await makeBuilder(new RowsWithLinkFilter()).build(
      { obra: `${linkedId},${ROW_FILTER.EMPTY}` },
      [relation],
    )
    expect(built.value).toEqual({
      $and: [
        { trashedAt: null },
        { $or: [{ _id: { $nin: ['ligado'] } }, { _id: { $in: ['pai'] } }] },
      ],
    })
  })

  it('a group subfield with the empty marker matches the item without value', async () => {
    const group = FieldFactory.makeFieldGroupField('dependentes')
    const table = TableFactory.makeTable({
      slug: 'colaboradores',
      fields: [group],
      groups: [
        {
          slug: 'dependentes',
          name: 'Dependentes',
          fields: [FieldFactory.makeTextShortField({ slug: 'nome' })],
          _schema: {},
        },
      ],
    })
    const filter = await makeBuilder().scopedFilter(table, {
      rawFilters: { 'dependentes-nome': ROW_FILTER.EMPTY },
    })
    expect(filter).toMatchObject({
      'dependentes.nome': { $in: [null, '', []] },
    })
  })
})
