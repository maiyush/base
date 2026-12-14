import { ObjectId } from 'mongodb'
import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUserInGroup } from '#tests/auth-fixtures'
import { stores } from '#tests/stores-fixtures'

import { BASE, ImportTestHelpers } from './helpers.import'

/**
 * `USE_INSTALLATION_IMPORT` is an area capability: it says nothing about WHICH
 * table receives fields and rows. The `POST /plans` already picks the target
 * (by id, or by the auto-match on the name), and the plan carries a snapshot
 * of each target table with its fields. The target list holds only the tables
 * the actor may write (`CREATE_FIELD` and `CREATE_ROW`); the `PATCH` side is in
 * `../plans/update/update.e2e.spec.ts`.
 */
describe('E2E Installation Import: target of POST /plans', () => {
  beforeEach(async () => {
    await kernel.ready()
    await stores.importConnections.collection().deleteMany({})
    await stores.importPlans.collection().deleteMany({})
    await stores.tables.collection().deleteMany({})
    await stores.fields.collection().deleteMany({})
    await stores.users.collection().deleteMany({})
    await stores.userGroups.collection().deleteMany({})
  })

  afterAll(async () => {
    await kernel.close()
  })

  /**
   * Another account's table with the name and slug of the source `clientes`.
   * `permissions: null` leaves `CREATE_FIELD`/`CREATE_ROW` with no binding,
   * and no binding denies.
   */
  async function seedVictimTable(): Promise<string> {
    const table = await stores.tables.create({
      name: 'Clientes',
      slug: 'clientes',
      type: 'TABLE',
      style: 'LIST',
      owner: new ObjectId(),
      permissions: null,
      fieldOrderList: [],
      fieldOrderForm: [],
    })
    return String(table._id)
  }

  async function importer(): Promise<string[]> {
    const { cookies } = await createAuthenticatedUserInGroup({
      groupSlug: 'importador',
      groupName: 'Importador',
      permissionSlugs: ['USE_INSTALLATION_IMPORT'],
      email: 'importador@lowcodejs.test',
    })
    return cookies
  }

  it('rejects the targetTableId of a table the actor does not write to', async () => {
    const victimId = await seedVictimTable()
    const cookies = await importer()
    const connectionId = await ImportTestHelpers.connect(cookies)

    const response = await supertest(kernel.server)
      .post(`${BASE}/plans`)
      .set('Cookie', cookies)
      .send({
        sourceConnectionId: connectionId,
        tables: [
          { source: 'clientes', targetTableId: victimId, scope: 'full' },
        ],
      })

    expect(response.statusCode).toBe(404)
    expect(response.body.code).toBe('IMPORT_TARGET_TABLE_NOT_FOUND')
    expect(await stores.importPlans.collection().countDocuments({})).toBe(0)
  })

  it('auto-match does not pick on its own the same-name table of another owner', async () => {
    const victimId = await seedVictimTable()
    const cookies = await importer()
    const connectionId = await ImportTestHelpers.connect(cookies)

    const response = await supertest(kernel.server)
      .post(`${BASE}/plans`)
      .set('Cookie', cookies)
      .send({
        sourceConnectionId: connectionId,
        tables: [{ source: 'clientes', scope: 'full' }],
      })

    expect(response.statusCode).toBe(201)
    expect(response.body.tables[0].target).toMatchObject({ create: true })
    expect(JSON.stringify(response.body)).not.toContain(victimId)
  })
})
