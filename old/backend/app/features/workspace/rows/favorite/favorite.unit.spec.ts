import { describe, expect, it } from 'vitest'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import { RowFavoriteRepository } from '#repositories/row-favorite/row-favorite.repository'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowFavoriteUseCase from './favorite.use-case'

const ROW_ID = '00000000000000000000aa01'
const NAME = FieldFactory.makeTextShortField({ _id: 'f-nome', slug: 'nome' })
const TABLE = TableFactory.makeTable({ slug: 'documentos', fields: [NAME] })

/** `documentos` with one row in the memory repositories. */
function world(): MemoryWorld {
  const w = new MemoryWorld()
  w.tables.seed(TABLE)
  w.rows.seed('documentos', { _id: ROW_ID, nome: 'Artigo', trashedAt: null })
  return w
}

const PAYLOAD = {
  slug: 'documentos',
  _id: ROW_ID,
  favorite: true,
  actor: actorOf('u-1'),
  locale: 'pt-BR',
  isOwner: true,
} as const

describe('rows > favorite', () => {
  it('marks and unmarks the row for the reader only', async () => {
    const w = world()
    const useCase = w.build(WorkspaceRowFavoriteUseCase)

    const marked = await useCase.execute(PAYLOAD)
    expect(marked.value).toEqual({ favorite: true })
    expect(await w.favorites.rowIdsOf('u-1', TABLE._id)).toEqual([ROW_ID])
    expect(await w.favorites.rowIdsOf('u-2', TABLE._id)).toEqual([])

    await useCase.execute({ ...PAYLOAD, favorite: false })
    expect(await w.favorites.rowIdsOf('u-1', TABLE._id)).toEqual([])
  })

  it('answers 404 for a row the guard hides, and marks nothing', async () => {
    const w = world()
    w.restrictRows().hidden.add(ROW_ID)

    const result = await w.build(WorkspaceRowFavoriteUseCase).execute(PAYLOAD)

    expect(result.value).toMatchObject({ status: 404, code: 'ROW_NOT_FOUND' })
    expect(await w.favorites.rowIdsOf('u-1', TABLE._id)).toEqual([])
  })

  it('answers its own 500 on an unexpected failure', async () => {
    const result = await world()
      .build(WorkspaceRowFavoriteUseCase, [
        provide(RowFavoriteRepository, {
          add: (): Promise<never> => Promise.reject(new Error('mongo down')),
        }),
      ])
      .execute(PAYLOAD)

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_ROW_FAVORITE_ERROR',
    })
  })
})
