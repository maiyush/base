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
 * The preview of a plan, without writing to the target. The plan table is
 * `scope: 'table'`, so no source row is read: the fake source only answers the
 * definition. Reading real rows is the `import` project's (`plan.import.spec.ts`).
 */
describe('E2E Installation Import Plan Dry Run', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  function dryRun(
    actor: IsolatedWorkspace,
    id: string,
    body: Record<string, unknown> = {},
  ): supertest.Test {
    return supertest(kernel.server)
      .post(`${BASE}/plans/${id}/dry-run`)
      .set('Cookie', actor.member.cookies)
      .set('x-workspace', actor.workspace.slug)
      .send(body)
  }

  it('reports each table of the plan', async () => {
    const { alpha } = await createIsolatedPair('import-dry-run', [
      'USE_INSTALLATION_IMPORT',
    ])
    ImportTestHelpers.useFakeSource().tables.set(
      'clientes',
      ImportTestHelpers.sourceTable(),
    )
    const connectionId = await ImportTestHelpers.seedConnection(alpha)
    const planId = await ImportTestHelpers.seedPlan(alpha, connectionId)

    const response = await dryRun(alpha, planId)

    expect(response.statusCode).toBe(200)
    expect(response.body.issues).toEqual([])
    expect(response.body.tables).toEqual([
      expect.objectContaining({
        source: 'clientes',
        willCreateTable: true,
        sampled: 0,
      }),
    ])
  })

  it('a plan non-existent or of another environment answers the same 404', async () => {
    const { alpha, beta } = await createIsolatedPair('import-dry-run', [
      'USE_INSTALLATION_IMPORT',
    ])
    ImportTestHelpers.useFakeSource()
    const foreign = await ImportTestHelpers.seedPlan(beta)

    for (const id of [MISSING, foreign]) {
      const response = await dryRun(alpha, id)
      expect(`${response.statusCode} ${response.body.code}`, id).toBe(
        '404 IMPORT_PLAN_NOT_FOUND',
      )
    }
  })

  it('a blank id and a limit out of range are 422', async () => {
    const { alpha } = await createIsolatedPair('import-dry-run', [
      'USE_INSTALLATION_IMPORT',
    ])

    const blank = await dryRun(alpha, '%20')
    const limit = await dryRun(alpha, MISSING, { limit: 0 })

    for (const response of [blank, limit]) {
      expect(`${response.statusCode} ${response.body.code}`).toBe(
        '422 VALIDATION_ERROR',
      )
    }
  })
})
