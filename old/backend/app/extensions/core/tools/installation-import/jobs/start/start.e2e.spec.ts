import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { kernel } from '#start/kernel'
import {
  createIsolatedPair,
  type IsolatedWorkspace,
} from '#tests/auth-fixtures'
import { orFail, stores } from '#tests/stores-fixtures'

import { BASE, ImportTestHelpers } from '../../test/helpers.import'

const MISSING = '507f1f77bcf86cd799439011'

/**
 * Applying a plan: the job is born queued in the actor's environment and goes to the
 * queue. Source and queue are the in-memory fakes; running the import itself is the
 * `import` project's (`apply.import.spec.ts`).
 */
describe('E2E Installation Import Job Start', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  function apply(actor: IsolatedWorkspace, id: string): supertest.Test {
    return supertest(kernel.server)
      .post(`${BASE}/plans/${id}/apply`)
      .set('Cookie', actor.member.cookies)
      .set('x-workspace', actor.workspace.slug)
  }

  it('queues the job of a valid plan', async () => {
    const { alpha } = await createIsolatedPair('import-apply', [
      'USE_INSTALLATION_IMPORT',
    ])
    ImportTestHelpers.useFakeSource().tables.set(
      'clientes',
      ImportTestHelpers.sourceTable(),
    )
    const queue = ImportTestHelpers.useFakeQueue()
    const connectionId = await ImportTestHelpers.seedConnection(alpha)
    const planId = await ImportTestHelpers.seedPlan(alpha, connectionId)

    const response = await apply(alpha, planId)

    expect(response.statusCode).toBe(202)
    expect(response.body).toEqual({
      jobId: expect.any(String),
      status: 'queued',
    })
    expect(queue.enqueued).toEqual([
      expect.objectContaining({ jobId: response.body.jobId, planId }),
    ])
    const stored = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      orFail(
        stores.importJobs.collection().findOne({ _id: response.body.jobId }),
      ),
    )
    expect(String(stored.workspace)).toBe(alpha.workspace._id)
  })

  it('a plan whose source table is gone is refused before queueing', async () => {
    const { alpha } = await createIsolatedPair('import-apply', [
      'USE_INSTALLATION_IMPORT',
    ])
    ImportTestHelpers.useFakeSource()
    const queue = ImportTestHelpers.useFakeQueue()
    const connectionId = await ImportTestHelpers.seedConnection(alpha)
    const planId = await ImportTestHelpers.seedPlan(alpha, connectionId)

    const response = await apply(alpha, planId)

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '400 IMPORT_PLAN_INVALID',
    )
    expect(queue.enqueued).toEqual([])
  })

  it('a plan non-existent or of another environment answers the same 404', async () => {
    const { alpha, beta } = await createIsolatedPair('import-apply', [
      'USE_INSTALLATION_IMPORT',
    ])
    const queue = ImportTestHelpers.useFakeQueue()
    const foreign = await ImportTestHelpers.seedPlan(beta)

    for (const id of [MISSING, foreign]) {
      const response = await apply(alpha, id)
      expect(`${response.statusCode} ${response.body.code}`, id).toBe(
        '404 IMPORT_PLAN_NOT_FOUND',
      )
    }
    expect(queue.enqueued).toEqual([])
  })

  it('a blank id is 422', async () => {
    const { alpha } = await createIsolatedPair('import-apply', [
      'USE_INSTALLATION_IMPORT',
    ])

    const response = await apply(alpha, '%20')

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
  })
})
