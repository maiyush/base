import { MongoClient } from 'mongodb'
import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

import { SOURCE_DB, SOURCE_URL } from './helpers.import'

/**
 * The plugin's rule number 1: the source is read-only, in each and every
 * circumstance.
 *
 * This spec does not inspect code; it proves by construction. The plugin connects
 * with the `importer` user, which has the `read` role on the source database (created by the
 * seed), and the MongoDB server itself refuses any write. Even if
 * someone writes an `insertOne` in the plugin tomorrow, the test still holds.
 */
describe('E2E Installation Import: the source is read-only', () => {
  beforeEach(async () => {
    await kernel.ready()
    await stores.importConnections.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
  })

  afterAll(async () => {
    await kernel.close()
  })

  it('the credential used by the plugin refuses every form of write', async () => {
    const connection = await MongoClient.connect(SOURCE_URL, {
      serverSelectionTimeoutMS: 5000,
    })

    const db = connection.db(SOURCE_DB)

    const customers = db.collection('clientes')

    await expect(customers.insertOne({ invasor: true })).rejects.toThrow(
      /not authorized|Unauthorized/i,
    )
    await expect(
      customers.updateOne({}, { $set: { invasor: true } }),
    ).rejects.toThrow(/not authorized|Unauthorized/i)
    await expect(customers.deleteOne({})).rejects.toThrow(
      /not authorized|Unauthorized/i,
    )
    await expect(customers.drop()).rejects.toThrow(
      /not authorized|Unauthorized/i,
    )
    // `$out` writes to a collection from a pipeline, that is why
    // SourceHandle does not expose a generic `aggregate`.
    await expect(
      customers.aggregate([{ $out: 'copia' }]).toArray(),
    ).rejects.toThrow(/not authorized|Unauthorized/i)

    await connection.close()
  })

  it('the full introspection flow changes nothing at the source', async () => {
    const { cookies } = await createAuthenticatedUser()

    const before = await countSource()

    const created = await supertest(kernel.server)
      .post('/tools/installation-import/connections')
      .set('Cookie', cookies)
      .send({
        name: 'Instalação legada',
        url: SOURCE_URL,
        systemDatabase: SOURCE_DB,
      })

    expect(created.statusCode).toBe(201)

    const connectionId = created.body._id

    const tables = await supertest(kernel.server)
      .get(`/tools/installation-import/connections/${connectionId}/tables`)
      .set('Cookie', cookies)

    expect(tables.statusCode).toBe(200)

    for (const table of tables.body.data) {
      const detail = await supertest(kernel.server)
        .get(
          `/tools/installation-import/connections/${connectionId}/tables/${table.slug}?sampleSize=10`,
        )
        .set('Cookie', cookies)

      expect(detail.statusCode).toBe(200)
    }

    const after = await countSource()

    expect(after).toEqual(before)
  })

  it('the source URL never comes out in an HTTP response', async () => {
    const { cookies } = await createAuthenticatedUser()

    const created = await supertest(kernel.server)
      .post('/tools/installation-import/connections')
      .set('Cookie', cookies)
      .send({
        name: 'Instalação legada',
        url: SOURCE_URL,
        systemDatabase: SOURCE_DB,
      })

    expect(created.statusCode).toBe(201)
    expect(created.body.url).toBeUndefined()
    expect(JSON.stringify(created.body)).not.toContain('mongodb://')

    const list = await supertest(kernel.server)
      .get('/tools/installation-import/connections')
      .set('Cookie', cookies)

    expect(list.statusCode).toBe(200)
    expect(JSON.stringify(list.body)).not.toContain('mongodb://')
  })
})

/** Count of all the source's collections, to compare before and after. */
async function countSource(): Promise<Record<string, number>> {
  const connection = await MongoClient.connect(SOURCE_URL, {
    serverSelectionTimeoutMS: 5000,
  })

  const db = connection.db(SOURCE_DB)
  const collections = await db.listCollections({}, { nameOnly: true }).toArray()

  const counts: Record<string, number> = {}
  for (const collection of collections) {
    counts[collection.name] = await db
      .collection(collection.name)
      .countDocuments()
  }

  await connection.close()
  return counts
}
