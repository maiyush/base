import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableRepository } from '#repositories/table/table.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowUpdateUseCase from './update.use-case'

const ROW_ID = '00000000000000000000aa01'
const NAME = FieldFactory.makeTextShortField({
  _id: 'f-nome',
  slug: 'nome',
  required: true,
})

/** `clientes` with `Ana`, created by `u-2`. */
function world(): MemoryWorld {
  const w = new MemoryWorld()
  w.tables.seed(TableFactory.makeTable({ slug: 'clientes', fields: [NAME] }))
  w.rows.seed('clientes', {
    _id: ROW_ID,
    nome: 'Ana',
    creator: 'u-2',
    trashedAt: null,
  })
  return w
}

function stored(w: MemoryWorld): unknown {
  return w.rows.of('clientes')[0]
}

const PAYLOAD = {
  slug: 'clientes',
  _id: ROW_ID,
  data: { nome: 'Bia' },
  actor: actorOf('u-1'),
  locale: 'pt-BR',
} as const

describe('rows > update', () => {
  it('writes the change on the row', async () => {
    const w = world()

    const result = await w
      .build(WorkspaceRowUpdateUseCase)
      .execute({ ...PAYLOAD, data: { ...PAYLOAD.data } })

    expect(result.value).toMatchObject({ _id: ROW_ID, nome: 'Bia' })
    expect(stored(w)).toMatchObject({ nome: 'Bia' })
  })

  it.each([
    ['table', { slug: 'sumida' }, 'TABLE_NOT_FOUND'],
    ['row', { _id: '00000000000000000000aa09' }, 'ROW_NOT_FOUND'],
  ])('answers 404 for a %s that does not exist', async (_, change, code) => {
    const result = await world()
      .build(WorkspaceRowUpdateUseCase)
      .execute({ ...PAYLOAD, data: { ...PAYLOAD.data }, ...change })

    expect(result.value).toMatchObject({ status: 404, code })
  })

  it('answers 403 when a contributor edits a row of someone else', async () => {
    const w = world()

    const result = await w
      .build(WorkspaceRowUpdateUseCase)
      .execute({ ...PAYLOAD, data: { ...PAYLOAD.data }, __ownOnly: true })

    expect(result.value).toMatchObject({ status: 403, code: 'OWN_ROW_ONLY' })
    expect(stored(w)).toMatchObject({ nome: 'Ana' })
  })

  it.each([
    ['a contributor', { __ownOnly: true }],
    ['a member', {}],
  ])(
    'answers 404 ROW_NOT_FOUND, as a missing row, to %s who cannot read the row',
    async (_, signals) => {
      const w = world()
      w.restrictRows().hidden.add(ROW_ID)

      const result = await w
        .build(WorkspaceRowUpdateUseCase)
        .execute({ ...PAYLOAD, data: { ...PAYLOAD.data }, ...signals })

      expect(result.value).toMatchObject({
        status: 404,
        code: 'ROW_NOT_FOUND',
      })
      expect(stored(w)).toMatchObject({ nome: 'Ana' })
    },
  )

  it('answers 403 with the guard reason, and writes nothing', async () => {
    const w = world()
    w.restrictRows().denied.set(ROW_ID, 'Fechado')

    const result = await w
      .build(WorkspaceRowUpdateUseCase)
      .execute({ ...PAYLOAD, data: { ...PAYLOAD.data } })

    expect(result.value).toMatchObject({ status: 403, message: 'Fechado' })
    expect(stored(w)).toMatchObject({ nome: 'Ana' })
  })

  it('answers 422 with the errors by field, and writes nothing', async () => {
    const w = world()

    const result = await w
      .build(WorkspaceRowUpdateUseCase)
      .execute({ ...PAYLOAD, data: { nome: '' } })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: { nome: expect.any(String) },
    })
    expect(stored(w)).toMatchObject({ nome: 'Ana' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await world()
      .build(WorkspaceRowUpdateUseCase, [
        provide(TableRepository, {
          activeDetailBySlug: (): Promise<never> =>
            Promise.reject(new Error('mongo down')),
        }),
      ])
      .execute({ ...PAYLOAD, data: { ...PAYLOAD.data } })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'UPDATE_ROW_TABLE_ERROR',
    })
  })
})
