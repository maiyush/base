import type { ServiceMock } from 'fastify-decorators/testing'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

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

import WorkspaceRowGroupCreateUseCase from './create.use-case'

function world(): GroupWorld {
  return seedGroupWorld()
}

function setup(
  w: GroupWorld,
  extra: ReadonlyArray<ServiceMock> = [],
): WorkspaceRowGroupCreateUseCase {
  return configureServiceTest({
    service: WorkspaceRowGroupCreateUseCase,
    mocks: groupMocks(w, extra),
  })
}

const PAYLOAD = {
  slug: 'pedidos',
  rowId: GROUP_ROW_ID,
  groupSlug: 'itens',
  data: { qtd: '7', senha: 'Nova!Senha1' },
  actor: actorOf('u-1'),
  locale: 'pt-BR' as const,
}

function itemCount(w: GroupWorld): number {
  const [row] = w.memory.rows.of('pedidos')
  if (!row) return 0
  return Row.restore(row).groupItems('itens').length
}

describe('group > create', () => {
  it('adds the published item with the password hashed, and answers it masked', async () => {
    const w = world()

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({
      qtd: '7',
      creator: 'u-1',
      status: 'published',
    })
    expect(result.value).not.toMatchObject({ senha: 'Nova!Senha1' })
    const [row] = w.memory.rows.of('pedidos')
    const stored = row && Row.restore(row).lastGroupItem('itens')
    expect(stored?.['senha']).toBe('hash:Nova!Senha1')
  })

  it('answers 422 with the field the shape check refuses, and adds nothing', async () => {
    const w = world()

    const result = await setup(w).execute({ ...PAYLOAD, data: { senha: 'x' } })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: { qtd: expect.any(String) },
    })
    expect(itemCount(w)).toBe(2)
  })

  it('answers 422 with the field a configured rule refuses', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      data: { ...PAYLOAD.data, qtd: GROUP_REFUSED_QTD },
    })

    expect(result.value).toMatchObject({
      status: 422,
      errors: { qtd: expect.any(String) },
    })
    expect(itemCount(w)).toBe(2)
  })

  it('answers 422 for a file that is not the actor upload', async () => {
    const w = world()

    const result = await setup(w).execute({
      ...PAYLOAD,
      data: { ...PAYLOAD.data, anexo: ['arq-alheio'] },
    })

    expect(result.value).toMatchObject({
      status: 422,
      errors: { anexo: expect.any(String) },
    })
    expect(itemCount(w)).toBe(2)
  })

  it('a contributor of the table cannot add to a row of someone else', async () => {
    const w = world()
    w.contributors.add('u-2')

    const result = await setup(w).execute({ ...PAYLOAD, actor: actorOf('u-2') })

    expect(result.value).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
    expect(itemCount(w)).toBe(2)
  })

  it('answers 404 ROW_NOT_FOUND, as a missing row, to a contributor who cannot read the row', async () => {
    const w = world()
    w.contributors.add('u-2')
    w.memory.restrictRows().hidden.add(GROUP_ROW_ID)

    const result = await setup(w).execute({ ...PAYLOAD, actor: actorOf('u-2') })

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
    expect(itemCount(w)).toBe(2)
  })

  it('answers the guard refusal, and adds nothing', async () => {
    const w = world()
    w.memory.restrictRows().denied.set(GROUP_ROW_ID, 'Fechado')

    const result = await setup(w).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 403 })
    expect(itemCount(w)).toBe(2)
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
      code: 'WORKSPACE_ROW_GROUP_CREATE_ERROR',
    })
  })
})
