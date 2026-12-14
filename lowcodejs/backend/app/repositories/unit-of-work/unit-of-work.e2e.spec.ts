import { left, right } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId, type Document } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import { stores } from '#tests/stores-fixtures'

import type { UnitOfWork } from './unit-of-work'
import MongoUnitOfWork from './unit-of-work.mongo'

/**
 * The unit of work on Mongo (decision #69): no transaction, a standalone `mongod`
 * refuses it. The callback runs as it is and a failure does not undo what was written.
 */
function workspace(slug: string, overrides: Document = {}): Document {
  return {
    name: slug,
    slug,
    dataDatabase: `data_${slug}`,
    owner: new ObjectId(),
    ...overrides,
  }
}

async function slugs(): Promise<string[]> {
  const docs = await stores.workspaces.collection().find({}).toArray()
  return docs.map((doc) => String(doc.slug)).sort()
}

describe('MongoUnitOfWork', () => {
  let transaction: UnitOfWork

  beforeEach(async () => {
    await stores.workspaces.collection().deleteMany({})
    transaction = getInstanceByToken<UnitOfWork>(MongoUnitOfWork)
  })

  it('commits every write of the callback together', async () => {
    await transaction.run(async () => {
      await stores.workspaces.collection().insertOne(workspace('primeiro'))
      await stores.workspaces.collection().insertOne(workspace('segundo'))
      return right(null)
    })

    expect(await slugs()).toEqual(['primeiro', 'segundo'])
  })

  it('a driver failure on the second write comes back as thrown, without undoing the first', async () => {
    const taken = new ObjectId()
    await stores.workspaces
      .collection()
      .insertOne(workspace('existente', { _id: taken }))

    await expect(
      transaction.run(async () => {
        await stores.workspaces.collection().insertOne(workspace('primeiro'))
        // Duplicate `_id`: E11000 from the server.
        await stores.workspaces
          .collection()
          .insertOne(workspace('segundo', { _id: taken }))
        return right(null)
      }),
    ).rejects.toThrow(/E11000/)

    expect(await slugs()).toEqual(['existente', 'primeiro'])
  })

  it('a Left comes back as the value', async () => {
    const result = await transaction.run(async () => left('RECUSADO'))

    expect(result.isLeft()).toBe(true)
    expect(result.value).toBe('RECUSADO')
  })

  it('a nested run runs its callback and returns the value', async () => {
    const result = await transaction.run(async () => {
      const inner = await transaction.run(async () => {
        await stores.workspaces.collection().insertOne(workspace('dentro'))
        return right('ok')
      })
      return right(inner.value)
    })

    expect(result.value).toBe('ok')
    expect(await slugs()).toEqual(['dentro'])
  })

  it('reads inside the callback see its own writes', async () => {
    const seen = await transaction.run(async () => {
      await stores.workspaces.collection().insertOne(workspace('visto'))
      return right(
        await stores.workspaces.collection().countDocuments({ slug: 'visto' }),
      )
    })

    expect(seen.value).toBe(1)
  })
})
