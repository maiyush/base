import type { ServiceMock } from 'fastify-decorators/testing'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { Row } from '#domain/row/row.entity'
import { actorOf } from '#tests/actor-fixtures'
import type { GroupWorld } from '#tests/row-group-fixtures'
import {
  failingGroupWorld,
  GROUP_REFUSED_QTD,
  GROUP_ROW_ID,
  groupMocks,
  seedGroupWorld,
} from '#tests/row-group-fixtures'

import WorkspaceRowGroupUpdateUseCase from './update.use-case'

function world(): GroupWorld {
  return seedGroupWorld()
}

function setup(
  w: GroupWorld,
  extra: ReadonlyArray<ServiceMock> = [],
): WorkspaceRowGroupUpdateUseCase {
  return configureServiceTest({
    service: WorkspaceRowGroupUpdateUseCase,
    mocks: groupMocks(w, extra),
  })
}

const WORKSPACE = { _id: '00000000000000000000ab01', dataDatabase: 'unit' }

const PAYLOAD = {
  slug: 'pedidos',
  rowId: GROUP_ROW_ID,
  groupSlug: 'itens',
  itemId: 'item-1',
  data: { qtd: '9' },
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

function storedItem(w: GroupWorld): unknown {
  const [row] = w.memory.rows.of('pedidos')
  return row && Row.restore(row).findGroupItem('itens', 'item-1')
}

describe('group > update', () => {
  it('publishes the change and keeps the stored password', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ _id: 'item-1', qtd: '9' })
    expect(result.value).not.toMatchObject({ senha: 'hash:segredo' })
    expect(storedItem(w)).toMatchObject({
      qtd: '9',
      status: 'published',
      senha: 'hash:segredo',
    })
  })

  it('answers 422 with the field a configured rule refuses, and writes nothing', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      data: { qtd: GROUP_REFUSED_QTD },
    })

    expect(result.value).toMatchObject({
      status: 422,
      errors: { qtd: expect.any(String) },
    })
    expect(storedItem(w)).toMatchObject({ qtd: '2' })
  })

  it('answers 422 for a user who is not a member of the workspace', async () => {
    const w = world()

    // Inside a workspace with no member: `u-fora` belongs to none.
    const result = await TenantScope.runWithWorkspaceScope(WORKSPACE, () =>
      setup(w).execute({ ...PAYLOAD, data: { responsavel: 'u-fora' } }),
    )

    expect(result.value).toMatchObject({
      status: 422,
      errors: { responsavel: expect.any(String) },
    })
    expect(storedItem(w)).not.toHaveProperty('responsavel')
  })

  it('answers 403 when a contributor edits a row of someone else', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      actor: actorOf('u-2'),
      __ownOnly: true,
    })

    expect(result.value).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
    expect(storedItem(w)).toMatchObject({ qtd: '2' })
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
    expect(storedItem(w)).toMatchObject({ qtd: '2' })
  })

  it('answers the guard refusal, and writes nothing', async () => {
    const w = world()
    w.memory.restrictRows().denied.set(GROUP_ROW_ID, 'Fechado')

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 403 })
    expect(storedItem(w)).toMatchObject({ qtd: '2' })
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
      code: 'WORKSPACE_ROW_GROUP_UPDATE_ERROR',
    })
  })
})
