import { RELATIONSHIP_REFUSAL } from '@lowcodejs/shared'
import type { Row } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { WRITE_REFUSAL, WriteRefusalError } from '#core/write-refusal'
import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { RowMemoryRepository } from '#repositories/row/row.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowCreateUseCase from './create.use-case'

const NAME = FieldFactory.makeTextShortField({
  _id: 'f-nome',
  slug: 'nome',
  required: true,
})

/** `clientes`, empty, with a required `nome`. */
function world(rows?: RowMemoryRepository): MemoryWorld {
  const w = new MemoryWorld({ rows })
  w.tables.seed(TableFactory.makeTable({ slug: 'clientes', fields: [NAME] }))
  return w
}

const PAYLOAD = {
  slug: 'clientes',
  data: { nome: 'Ana' },
  actor: actorOf('u-1'),
  locale: 'pt-BR',
} as const

describe('rows > create', () => {
  it('creates the row with the actor as creator', async () => {
    const w = world()

    const result = await w.build(WorkspaceRowCreateUseCase).execute({
      ...PAYLOAD,
      data: { ...PAYLOAD.data },
    })

    expect(result.value).toMatchObject({ nome: 'Ana', creator: 'u-1' })
    expect(w.rows.of('clientes')).toHaveLength(1)
  })

  it('answers 404 for a table that does not exist', async () => {
    const result = await world()
      .build(WorkspaceRowCreateUseCase)
      .execute({ ...PAYLOAD, data: { ...PAYLOAD.data }, slug: 'sumida' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })

  it('answers 403 with the guard reason, and writes nothing', async () => {
    const w = world()
    w.restrictRows().createDenied = 'Fora do horario'

    const result = await w
      .build(WorkspaceRowCreateUseCase)
      .execute({ ...PAYLOAD, data: { ...PAYLOAD.data } })

    expect(result.value).toMatchObject({
      status: 403,
      message: 'Fora do horario',
    })
    expect(w.rows.of('clientes')).toEqual([])
  })

  it('answers 422 with the errors by field, and writes nothing', async () => {
    const w = world()

    const result = await w
      .build(WorkspaceRowCreateUseCase)
      .execute({ ...PAYLOAD, data: { nome: '' } })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
      errors: { nome: expect.any(String) },
    })
    expect(w.rows.of('clientes')).toEqual([])
  })

  it('keeps the code of a refusal the driver raised', async () => {
    const refusing = new (class extends RowMemoryRepository {
      override create(): Promise<Row> {
        return Promise.reject(
          new WriteRefusalError({
            kind: WRITE_REFUSAL.RELATIONSHIP_LINK,
            refusal: RELATIONSHIP_REFUSAL.TARGET_MAX,
          }),
        )
      }
    })()

    const result = await world(refusing)
      .build(WorkspaceRowCreateUseCase)
      .execute({ ...PAYLOAD, data: { ...PAYLOAD.data } })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'RELATIONSHIP_TARGET_MAX',
    })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await world()
      .build(WorkspaceRowCreateUseCase, [
        provide(TableRepository, {
          activeDetailBySlug: (): Promise<never> =>
            Promise.reject(new Error('mongo down')),
        }),
      ])
      .execute({ ...PAYLOAD, data: { ...PAYLOAD.data } })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_CREATE_ERROR',
    })
  })
})
