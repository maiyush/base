import type { ServiceMock } from 'fastify-decorators/testing'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { Row } from '#domain/row/row.entity'
import { actorOf } from '#tests/actor-fixtures'
import type { GroupWorld } from '#tests/row-group-fixtures'
import {
  failingGroupWorld,
  GROUP_ROW_ID,
  groupMocks,
  seedGroupWorld,
} from '#tests/row-group-fixtures'

import WorkspaceRowGroupDeleteUseCase from './delete.use-case'

function world(): GroupWorld {
  return seedGroupWorld()
}

function setup(
  w: GroupWorld,
  extra: ReadonlyArray<ServiceMock> = [],
): WorkspaceRowGroupDeleteUseCase {
  return configureServiceTest({
    service: WorkspaceRowGroupDeleteUseCase,
    mocks: groupMocks(w, extra),
  })
}

const PAYLOAD = {
  slug: 'pedidos',
  rowId: GROUP_ROW_ID,
  groupSlug: 'itens',
  itemId: 'item-1',
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

function itemIds(w: GroupWorld): string[] {
  const [row] = w.memory.rows.of('pedidos')
  if (!row) return []
  return Row.restore(row)
    .groupItems('itens')
    .map((item) => item._id)
}

describe('group > delete', () => {
  it('removes the item from the parent row', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toBeNull()
    expect(itemIds(w)).toEqual(['item-2'])
  })

  it('answers 403 when a contributor removes from a row of someone else', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      actor: actorOf('u-2'),
      __ownOnly: true,
    })

    expect(result.value).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
    expect(itemIds(w)).toEqual(['item-1', 'item-2'])
  })

  it('answers 404 ROW_NOT_FOUND, as a missing row, to a contributor who cannot read the row', async () => {
    const w = world()
    w.memory.restrictRows().hidden.add(GROUP_ROW_ID)

    const result = await setup(w).execute({
      ...PAYLOAD,
      actor: actorOf('u-2'),
      __ownOnly: true,
    })

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
    expect(itemIds(w)).toEqual(['item-1', 'item-2'])
  })

  it('answers the guard refusal, and removes nothing', async () => {
    const w = world()
    w.memory.restrictRows().denied.set(GROUP_ROW_ID, 'Fechado')

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 403 })
    expect(itemIds(w)).toEqual(['item-1', 'item-2'])
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['hidden group', { groupSlug: 'notas' }, 'GROUP_NOT_FOUND'],
    ['row', { rowId: '00000000000000000000bb09' }, 'ROW_NOT_FOUND'],
    ['item', { itemId: 'item-9' }, 'ITEM_NOT_FOUND'],
  ])('answers 404 for a %s', async (_, change, code) => {
    const result = await setup(world()).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await setup(failingGroupWorld()).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_GROUP_DELETE_ERROR',
    })
  })
})
