import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { Row } from '#domain/row/row.entity'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import type { GroupWorld } from '#tests/row-group-fixtures'
import {
  failingGroupWorld,
  GROUP_ROW_ID,
  groupMocks,
  seedGroupWorld,
} from '#tests/row-group-fixtures'

import WorkspaceRowGroupAutoSaveUseCase from './auto-save.use-case'

const NOW = new Date('2026-10-16T12:00:00Z')

function world(): GroupWorld {
  return seedGroupWorld()
}

function setup(w: GroupWorld): WorkspaceRowGroupAutoSaveUseCase {
  return configureServiceTest({
    service: WorkspaceRowGroupAutoSaveUseCase,
    mocks: [...groupMocks(w), provide(DateContract, new DateFake(NOW))],
  })
}

const WORKSPACE = { _id: '00000000000000000000ab01', dataDatabase: 'unit' }

const PAYLOAD = {
  slug: 'pedidos',
  rowId: GROUP_ROW_ID,
  groupSlug: 'itens',
  data: { senha: 'Rascunho!1' },
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

function items(w: GroupWorld): unknown[] {
  const [row] = w.memory.rows.of('pedidos')
  if (!row) return []
  return Row.restore(row).groupItems('itens')
}

describe('group > auto-save', () => {
  it('without an item, adds a draft even with the required field missing', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 'draft',
      draftAt: NOW.toISOString(),
      creator: 'u-1',
    })
    expect(result.value).not.toMatchObject({ senha: 'Rascunho!1' })
    expect(items(w).at(-1)).toMatchObject({ senha: 'hash:Rascunho!1' })
  })

  it('with an item, saves the change on it as a draft', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      _id: 'item-1',
      data: { qtd: '3' },
    })

    expect(result.value).toMatchObject({
      _id: 'item-1',
      qtd: '3',
      status: 'draft',
    })
    expect(items(w)).toHaveLength(2)
  })

  it('answers 404 for an item that does not exist', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, _id: 'item-9' })

    expect(result.value).toMatchObject({ status: 404, code: 'ITEM_NOT_FOUND' })
    expect(items(w)).toHaveLength(2)
  })

  it('answers 422 for a filled field of the wrong shape', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      data: { qtd: ['a', 'b'] },
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: { qtd: expect.any(String) },
    })
    expect(items(w)).toHaveLength(2)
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
    expect(items(w)).toHaveLength(2)
  })

  it('answers 403 when a contributor writes on a row of someone else', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      actor: actorOf('u-2'),
      __ownOnly: true,
    })

    expect(result.value).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
    expect(items(w)).toHaveLength(2)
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
    expect(items(w)).toHaveLength(2)
  })

  it('answers the guard refusal, and writes nothing', async () => {
    const w = world()
    w.memory.restrictRows().denied.set(GROUP_ROW_ID, 'Fechado')

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 403 })
    expect(items(w)).toHaveLength(2)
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
      code: 'WORKSPACE_ROW_GROUP_AUTO_SAVE_ERROR',
    })
  })
})
