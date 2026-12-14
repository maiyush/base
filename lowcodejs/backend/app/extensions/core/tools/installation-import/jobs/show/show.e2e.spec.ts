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
 * The status of an import job. The job is `scoped: true`: a job of another
 * environment answers exactly like one that does not exist.
 */
describe('E2E Installation Import Job Show', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  function show(actor: IsolatedWorkspace, id: string): supertest.Test {
    return supertest(kernel.server)
      .get(`${BASE}/jobs/${id}`)
      .set('Cookie', actor.member.cookies)
      .set('x-workspace', actor.workspace.slug)
  }

  it('shows the status of the own job', async () => {
    const { alpha } = await createIsolatedPair('import-job', [
      'USE_INSTALLATION_IMPORT',
    ])
    const jobId = await ImportTestHelpers.seedJob(alpha)

    const response = await show(alpha, jobId)

    expect(response.statusCode).toBe(200)
    expect(response.body).toMatchObject({
      _id: jobId,
      status: 'failed',
      phase: 'rows',
      errorCount: 1,
    })
    expect(response.body.errors).toHaveLength(1)
  })

  it('the status of a job non-existent or of another environment answers the same 404', async () => {
    const { alpha, beta } = await createIsolatedPair('import-job', [
      'USE_INSTALLATION_IMPORT',
    ])
    const jobId = await ImportTestHelpers.seedJob(alpha)

    for (const id of [MISSING, jobId]) {
      const response = await show(beta, id)
      expect(`${response.statusCode} ${response.body.code}`, id).toBe(
        '404 IMPORT_JOB_NOT_FOUND',
      )
    }
  })

  it('a blank id is 422', async () => {
    const { alpha } = await createIsolatedPair('import-job', [
      'USE_INSTALLATION_IMPORT',
    ])

    const response = await show(alpha, '%20')

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
  })
})
