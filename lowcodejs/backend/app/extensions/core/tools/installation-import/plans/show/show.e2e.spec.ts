import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createIsolatedPair,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'

import { BASE, ImportTestHelpers } from '../../test/helpers.import'

const MISSING = '507f1f77bcf86cd799439011'

/**
 * The plan is `scoped: false` (it **says** where it imports to, in
 * `targetWorkspace`), so the read must compare the target with the request's
 * environment -- and the funnel for that is `plan-store`, which feeds the routes,
 * the dry-run and the apply.
 */
describe('E2E Installation Import Plan Show', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  function show(actor: IsolatedWorkspace, id: string): supertest.Test {
    return supertest(kernel.server)
      .get(`${BASE}/plans/${id}`)
      .set('Cookie', actor.member.cookies)
      .set('x-workspace', actor.workspace.slug)
  }

  it('the plan of one environment is not readable from the other', async () => {
    const { alpha, beta } = await createIsolatedPair('import-plan', [
      'MANAGE_TOOLS',
      'USE_INSTALLATION_IMPORT',
    ])
    const planId = await ImportTestHelpers.seedPlan(alpha)

    const own = await show(alpha, planId)

    expect(own.statusCode).toBe(200)
    expect(own.body.tables).toEqual([
      expect.objectContaining({
        source: expect.objectContaining({ collection: 'clientes' }),
      }),
    ])

    for (const id of [planId, MISSING]) {
      const other = await show(beta, id)
      expect(`${other.statusCode} ${other.body.code}`, id).toBe(
        '404 IMPORT_PLAN_NOT_FOUND',
      )
    }
  })

  it('a blank id is 422', async () => {
    const { alpha } = await createIsolatedPair('import-plan', [
      'USE_INSTALLATION_IMPORT',
    ])

    const response = await show(alpha, '%20')

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
  })
})
