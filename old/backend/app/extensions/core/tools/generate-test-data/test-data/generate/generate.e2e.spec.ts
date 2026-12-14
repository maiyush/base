import { TABLE_PERMISSION } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { relateTables } from '#tests/relationship-api-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'
import { grantGroup } from '#tests/table-seed-fixtures'
import { TEST_DATA, waitGenerationJob } from '#tests/test-data-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

/**
 * Generate in the API suite (TOOL-03): the accepted job finishes with the requested total in the
 * table and max(1, floor(n/20)) rows in the related one; without CREATE_ROW on the
 * related one, 403 and nothing goes in; a body outside the rule is refused.
 */
describe('E2E Generate Test Data Generate', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true, relationships: true })
  })

  function generate(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server)
      .post(TEST_DATA)
      .set('Cookie', cookies)
      .send(body)
  }

  async function total(cookies: string[], slug: string): Promise<number> {
    const response = await supertest(kernel.server)
      .get(`/tables/${slug}/rows/paginated?perPage=1`)
      .set('Cookie', cookies)
    return response.body.meta.total
  }

  it('the job finishes with the total in the table and the quota of the related one', async () => {
    const { cookies } = await createAuthenticatedUser()
    const customers = await provisionTable(cookies, 'Clientes Gerados')
    const orders = await provisionTable(cookies, 'Pedidos Gerados')
    await relateTables(cookies, orders, customers, { name: 'Cliente' })

    const started = await generate(cookies, {
      tableId: orders._id,
      quantity: 50,
    })
    const job = await waitGenerationJob(cookies, started.body.jobId)

    expect(started.statusCode).toBe(202)
    expect(started.body).toMatchObject({
      jobId: expect.any(String),
      message: expect.any(String),
    })
    expect(job).toMatchObject({
      jobId: started.body.jobId,
      status: 'completed',
      total: 50,
      processed: 50,
      percentage: 100,
      error: null,
    })
    expect(await total(cookies, orders.slug)).toBe(50)
    expect(await total(cookies, customers.slug)).toBe(2)
  })

  it('without CREATE_ROW on the related one 403 and nothing goes in', async () => {
    const owner = await createAuthenticatedUser()
    const customers = await provisionTable(owner.cookies, 'Clientes Fechada')
    const orders = await provisionTable(owner.cookies, 'Pedidos Aberta')
    await relateTables(owner.cookies, orders, customers, { name: 'Cliente' })
    const generator = await createAuthenticatedUserInGroup({
      groupSlug: 'gera-sem-relacionada',
      groupName: 'Gerador',
      permissionSlugs: [
        'USE_TEST_DATA_GENERATOR',
        TABLE_PERMISSION.VIEW_TABLE,
        TABLE_PERMISSION.VIEW_ROW,
        TABLE_PERMISSION.CREATE_ROW,
      ],
      email: 'gera-sem-relacionada@lowcodejs.test',
    })
    await grantGroup(orders._id, 'gera-sem-relacionada', [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
      TABLE_PERMISSION.CREATE_ROW,
    ])
    await grantGroup(customers._id, 'gera-sem-relacionada', [
      TABLE_PERMISSION.VIEW_TABLE,
      TABLE_PERMISSION.VIEW_ROW,
    ])

    const response = await generate(generator.cookies, {
      tableId: orders._id,
      quantity: 3,
    })

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '403 INSUFFICIENT_PERMISSIONS',
    )
    expect(await total(owner.cookies, orders.slug)).toBe(0)
  })

  it('non-existent table 404; quantity and body outside the rule 422; visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Gerada')
    const cases: Array<[string[], object, string]> = [
      [cookies, { tableId: MISSING_ID, quantity: 5 }, '404 TABLE_NOT_FOUND'],
      [cookies, { tableId: 'nao-e-id', quantity: 5 }, '404 TABLE_NOT_FOUND'],
      [cookies, { tableId: table._id, quantity: 0 }, '422 VALIDATION_ERROR'],
      [cookies, { tableId: table._id, quantity: 1e14 }, '422 VALIDATION_ERROR'],
      [cookies, { quantity: 5 }, '422 VALIDATION_ERROR'],
      [[], { tableId: table._id, quantity: 5 }, '401 AUTHENTICATION_REQUIRED'],
    ]

    for (const [who, body, expected] of cases) {
      const response = await generate(who, body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe(expected)
    }
  })
})
