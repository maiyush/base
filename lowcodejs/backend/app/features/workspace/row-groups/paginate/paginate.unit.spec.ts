import type { ServiceMock } from 'fastify-decorators/testing'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { Row } from '#domain/row/row.entity'
import { actorOf } from '#tests/actor-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'
import type { GroupWorld } from '#tests/row-group-fixtures'
import {
  failingGroupWorld,
  GROUP_ROW_ID,
  groupMocks,
  seedGroupWorld,
} from '#tests/row-group-fixtures'

import WorkspaceRowGroupPaginateUseCase from './paginate.use-case'

/** The seeded group plus `item-3`, whose `qtd` carries an accent. */
function world(): GroupWorld {
  const w = seedGroupWorld()
  const [row] = w.memory.rows.of('pedidos')
  if (!row) throw new Error('sem row')
  row['itens'] = [
    ...Row.restore(row).groupItems('itens'),
    makeRow({ _id: 'item-3', qtd: 'Ação' }),
  ]
  return w
}

function setup(
  w: GroupWorld,
  extra: ReadonlyArray<ServiceMock> = [],
): WorkspaceRowGroupPaginateUseCase {
  return configureServiceTest({
    service: WorkspaceRowGroupPaginateUseCase,
    mocks: groupMocks(w, extra),
  })
}

const PAYLOAD = {
  slug: 'pedidos',
  rowId: GROUP_ROW_ID,
  groupSlug: 'itens',
  page: 1,
  perPage: 1,
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

describe('group > paginated', () => {
  it('pages the live items, masked, with the meta of the whole list', async () => {
    const result = await setup(world()).execute({ ...PAYLOAD, page: 2 })

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.data.map((item) => item._id)).toEqual(['item-3'])
    expect(result.value.meta).toMatchObject({ total: 2, lastPage: 2, page: 2 })
  })

  it('searches the text subfields without accent nor case', async () => {
    const result = await setup(world()).execute({
      ...PAYLOAD,
      perPage: 10,
      search: 'ACAO',
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data.map((item) => item._id)).toEqual(['item-3'])
  })

  it('never searches the password hash', async () => {
    const result = await setup(world()).execute({
      ...PAYLOAD,
      perPage: 10,
      search: 'segredo',
    })

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.data).toEqual([])
    expect(result.value.meta.total).toBe(0)
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['hidden group', { groupSlug: 'notas' }, 'GROUP_NOT_FOUND'],
    ['row', { rowId: '00000000000000000000bb09' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s', async (_, change, code) => {
    const result = await setup(world()).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await setup(failingGroupWorld()).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_GROUP_PAGINATE_ERROR',
    })
  })
})
