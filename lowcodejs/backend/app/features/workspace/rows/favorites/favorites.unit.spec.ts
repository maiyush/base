import { describe, expect, it } from 'vitest'

import { TableFactory } from '#database/factories/table.factory'
import { actorOf } from '#tests/actor-fixtures'
import { MemoryWorld } from '#tests/memory-world-fixtures'

import WorkspaceRowFavoritesUseCase from './favorites.use-case'

const TABLE = TableFactory.makeTable({ slug: 'documentos' })

describe('rows > favorites', () => {
  it("answers the ids the reader marked, not someone else's", async () => {
    const w = new MemoryWorld()
    w.tables.seed(TABLE)
    await w.favorites.add('u-1', TABLE._id, 'r1')
    await w.favorites.add('u-2', TABLE._id, 'r2')

    const result = await w
      .build(WorkspaceRowFavoritesUseCase)
      .execute({ slug: 'documentos', actor: actorOf('u-1') })

    expect(result.value).toEqual({ ids: ['r1'] })
  })

  it('answers 404 for a table that does not exist', async () => {
    const result = await new MemoryWorld()
      .build(WorkspaceRowFavoritesUseCase)
      .execute({ slug: 'sumida', actor: actorOf('u-1') })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
  })
})
