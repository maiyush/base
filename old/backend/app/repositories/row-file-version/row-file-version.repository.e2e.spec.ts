import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { stores } from '#tests/stores-fixtures'

import { RowFileVersionMemoryRepository } from './row-file-version.memory.repository'
import RowFileVersionMongoRepository from './row-file-version.mongo.repository'
import type { RowFileVersionRepository } from './row-file-version.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): RowFileVersionRepository =>
    getInstanceByToken<RowFileVersionRepository>(RowFileVersionMongoRepository),
  memory: (): RowFileVersionRepository => new RowFileVersionMemoryRepository(),
} satisfies Record<string, () => RowFileVersionRepository>

const TARGET = {
  table: new ObjectId().toHexString(),
  row: 'row-1',
  field: new ObjectId().toHexString(),
}
const OTHER = { ...TARGET, row: 'row-2' }
const AUTHOR = new ObjectId().toHexString()

describe.each(Object.entries(IMPLEMENTATIONS))(
  'RowFileVersionRepository (%s)',
  (_name, make) => {
    let versions: RowFileVersionRepository

    beforeEach(async () => {
      await stores.rowFileVersions.collection().deleteMany({})
      versions = make()
    })

    it('lists the versions of one file, newest first, as ids', async () => {
      const first = new ObjectId().toHexString()
      const second = new ObjectId().toHexString()
      await versions.add({ ...TARGET, storage: first, author: AUTHOR })
      await new Promise((resolve) => setTimeout(resolve, 5))
      await versions.add({ ...TARGET, storage: second, author: null })
      await versions.add({ ...OTHER, storage: first, author: AUTHOR })

      const listed = await versions.listOf(TARGET)

      expect(listed.map((version) => version.storage)).toEqual([second, first])
      expect(listed[1]?.author).toBe(AUTHOR)
    })

    it('finds a version only through its own file, and removes it', async () => {
      await versions.add({
        ...TARGET,
        storage: new ObjectId().toHexString(),
        author: null,
      })
      const [stored] = await versions.listOf(TARGET)
      const id = stored?._id ?? ''

      expect(await versions.findOf(OTHER, id)).toBeNull()
      expect((await versions.findOf(TARGET, id))?._id).toBe(id)

      await versions.remove(id)
      expect(await versions.listOf(TARGET)).toEqual([])
    })
  },
)
