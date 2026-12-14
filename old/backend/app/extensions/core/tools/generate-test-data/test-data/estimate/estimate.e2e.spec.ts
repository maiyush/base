import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { provisionTable } from '#tests/table-api-fixtures'
import { TEST_DATA } from '#tests/test-data-fixtures'

const MISSING_ID = '507f1f77bcf86cd799439011'

/**
 * Estimate in the API suite (TOOL-03): a request within the ceiling comes out whole and
 * without simulation; above the ceiling, simulated; a table the actor does not see is 404 like
 * the non-existent one (S-93); a quantity that is not a positive integer is 422.
 */
describe('E2E Generate Test Data Estimate', () => {
  beforeEach(async () => {
    await resetTableSuite()
  })

  function estimate(cookies: string[], body: object): supertest.Test {
    return supertest(kernel.server)
      .post(`${TEST_DATA}/estimate`)
      .set('Cookie', cookies)
      .send(body)
  }

  it('within the cap comes out whole; above it, simulated', async () => {
    const { cookies } = await createAuthenticatedUser()
    const table = await provisionTable(cookies, 'Estimada')

    const within = await estimate(cookies, { tableId: table._id, quantity: 50 })
    const above = await estimate(cookies, {
      tableId: table._id,
      quantity: 10_000_000,
    })

    expect(within.statusCode).toBe(200)
    expect(within.body).toMatchObject({
      requested: 50,
      realTargetQuantity: 50,
      simulatedQuantity: 0,
      cappedBy: 'requested',
      willSimulate: false,
    })
    expect(within.body.rowBytes).toBeGreaterThan(0)
    expect(Array.isArray(within.body.warnings)).toBe(true)
    expect(['hard_cap', 'budget']).toContain(above.body.cappedBy)
    expect(above.body.willSimulate).toBe(true)
    expect(above.body.simulatedQuantity).toBeGreaterThan(0)
  })

  it('non-existent or hidden table 404; quantity and body outside the rule 422; visitor 401', async () => {
    const owner = await createAuthenticatedUser()
    const table = await provisionTable(owner.cookies, 'Alheia')
    const outsider = await createAuthenticatedUserInGroup({
      groupSlug: 'estima-fora',
      groupName: 'Gerador',
      permissionSlugs: ['USE_TEST_DATA_GENERATOR'],
      email: 'estima-fora@lowcodejs.test',
    })
    const cases: Array<[string[], object, string]> = [
      [
        owner.cookies,
        { tableId: MISSING_ID, quantity: 5 },
        '404 TABLE_NOT_FOUND',
      ],
      [
        owner.cookies,
        { tableId: 'nao-e-id', quantity: 5 },
        '404 TABLE_NOT_FOUND',
      ],
      [
        outsider.cookies,
        { tableId: table._id, quantity: 5 },
        '404 TABLE_NOT_FOUND',
      ],
      [
        owner.cookies,
        { tableId: table._id, quantity: 0 },
        '422 VALIDATION_ERROR',
      ],
      [
        owner.cookies,
        { tableId: table._id, quantity: 2.5 },
        '422 VALIDATION_ERROR',
      ],
      [
        owner.cookies,
        { tableId: table._id, quantity: 1e14 },
        '422 VALIDATION_ERROR',
      ],
      [owner.cookies, { quantity: 5 }, '422 VALIDATION_ERROR'],
      [[], { tableId: table._id, quantity: 5 }, '401 AUTHENTICATION_REQUIRED'],
    ]

    for (const [cookies, body, expected] of cases) {
      const response = await estimate(cookies, body)
      expect(
        `${response.statusCode} ${response.body.code}`,
        JSON.stringify(body),
      ).toBe(expected)
    }
  })
})
