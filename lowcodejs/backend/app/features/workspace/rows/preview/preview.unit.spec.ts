import type { ServiceMock } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { TableRepository } from '#repositories/table/table.repository'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'
import { makeRow } from '#tests/row-access-guard-fixtures'

import WorkspaceRowPreviewUseCase from './preview.use-case'

const NAME = FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' })

/** `clientes` titled by `nome`, with `r-1` (shared slug `ana`). */
function world(): MemoryWorld {
  const w = new MemoryWorld()
  w.tables.seed(
    TableFactory.makeTable({
      name: 'Clientes',
      slug: 'clientes',
      fields: [NAME],
      rowSlugFieldId: NAME._id,
    }),
  )
  w.rows
    .of('clientes')
    .push(makeRow({ _id: 'r-1', nome: '  Ana  ', sharedRowSlug: 'ana' }))
  return w
}

function setup(
  w: MemoryWorld,
  extra: ReadonlyArray<ServiceMock> = [],
): WorkspaceRowPreviewUseCase {
  return w.build(WorkspaceRowPreviewUseCase, extra)
}

const BASE = { slug: 'clientes', locale: 'pt-BR' as const }

describe('rows > preview', () => {
  it.each([
    ['id', { _id: 'r-1' }],
    ['shared slug', { rowSlug: 'ana' }],
  ])(
    'answers the title and the table of the row found by %s',
    async (_, by) => {
      const result = await setup(world()).execute({ ...BASE, ...by })

      expect(result.value).toEqual({ title: 'Ana', table: 'Clientes' })
    },
  )

  it('answers 400 without an id or a slug', async () => {
    const result = await setup(world()).execute(BASE)

    expect(result.value).toMatchObject({
      status: 400,
      code: 'ROW_PREVIEW_TARGET_REQUIRED',
    })
  })

  it.each([
    ['row', { ...BASE, _id: 'r-9' }],
    [
      'table, with the same answer as a row',
      { ...BASE, slug: 'sumida', _id: 'r-1' },
    ],
  ])('answers 404 for a %s that does not exist', async (_, payload) => {
    const result = await setup(world()).execute(payload)

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await setup(world(), [
      provide(TableRepository, {
        activeDetailBySlug: (): Promise<never> =>
          Promise.reject(new Error('mongo down')),
      }),
    ]).execute({ ...BASE, _id: 'r-1' })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_PREVIEW_ERROR',
    })
  })
})
