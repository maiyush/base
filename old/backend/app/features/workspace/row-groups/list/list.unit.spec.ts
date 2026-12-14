import type { ServiceMock } from 'fastify-decorators/testing'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { actorOf } from '#tests/actor-fixtures'
import type { GroupWorld } from '#tests/row-group-fixtures'
import {
  failingGroupWorld,
  GROUP_ROW_ID,
  groupMocks,
  seedGroupWorld,
} from '#tests/row-group-fixtures'

import WorkspaceRowGroupListUseCase from './list.use-case'

function world(): GroupWorld {
  return seedGroupWorld()
}

function setup(
  w: GroupWorld,
  extra: ReadonlyArray<ServiceMock> = [],
): WorkspaceRowGroupListUseCase {
  return configureServiceTest({
    service: WorkspaceRowGroupListUseCase,
    mocks: groupMocks(w, extra),
  })
}

const PAYLOAD = {
  slug: 'pedidos',
  rowId: GROUP_ROW_ID,
  groupSlug: 'itens',
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

describe('group > list', () => {
  it('answers the live items with the passwords masked', async () => {
    const result = await setup(world()).execute(PAYLOAD)

    expect(result.isRight()).toBe(true)
    if (result.isLeft()) return
    expect(result.value.map((item) => item._id)).toEqual(['item-1'])
    expect(result.value[0]).not.toMatchObject({ senha: 'hash:segredo' })
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['hidden group', { groupSlug: 'notas' }, 'GROUP_NOT_FOUND'],
    ['row', { rowId: '00000000000000000000bb09' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s', async (_, change, code) => {
    const result = await setup(world()).execute({ ...PAYLOAD, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers 404 for a parent row the guard hides', async () => {
    const w = world()
    w.memory.restrictRows().hidden.add(GROUP_ROW_ID)

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await setup(failingGroupWorld()).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_GROUP_LIST_ERROR',
    })
  })
})
