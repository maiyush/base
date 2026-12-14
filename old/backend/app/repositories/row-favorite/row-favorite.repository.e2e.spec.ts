import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { stores } from '#tests/stores-fixtures'

import { RowFavoriteMemoryRepository } from './row-favorite.memory.repository'
import RowFavoriteMongoRepository from './row-favorite.mongo.repository'
import type { RowFavoriteRepository } from './row-favorite.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): RowFavoriteRepository =>
    getInstanceByToken<RowFavoriteRepository>(RowFavoriteMongoRepository),
  memory: (): RowFavoriteRepository => new RowFavoriteMemoryRepository(),
} satisfies Record<string, () => RowFavoriteRepository>

const ALICE = new ObjectId().toHexString()
const BOB = new ObjectId().toHexString()
const TABLE = new ObjectId().toHexString()
const OTHER_TABLE = new ObjectId().toHexString()

describe.each(Object.entries(IMPLEMENTATIONS))(
  'RowFavoriteRepository (%s)',
  (_name, make) => {
    let favorites: RowFavoriteRepository

    beforeEach(async () => {
      await stores.rowFavorites.collection().deleteMany({})
      favorites = make()
    })

    it('marks once even when marked twice, per user and table', async () => {
      await favorites.add(ALICE, TABLE, 'r1')
      await favorites.add(ALICE, TABLE, 'r1')
      await favorites.add(BOB, TABLE, 'r2')
      await favorites.add(ALICE, OTHER_TABLE, 'r3')

      expect(await favorites.rowIdsOf(ALICE, TABLE)).toEqual(['r1'])
      expect(await favorites.rowIdsOf(BOB, TABLE)).toEqual(['r2'])
    })

    it('unmarks, and unmarking what is not marked does not fail', async () => {
      await favorites.add(ALICE, TABLE, 'r1')

      await favorites.remove(ALICE, TABLE, 'r1')
      await favorites.remove(ALICE, TABLE, 'r9')

      expect(await favorites.rowIdsOf(ALICE, TABLE)).toEqual([])
    })
  },
)
