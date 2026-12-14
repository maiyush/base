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
 * The failure report of an import job. Each failure carries the value of the field
 * that came from the source installation -- business data of the customer the
 * import was done for. Without scope, the operator of environment B opened the
 * report of a job of environment A and read its content.
 *
 * The two accounts are members of different environments and neither has instance
 * authority: an installation MASTER bypasses the environment guard by design,
 * and the spec would be measuring the bypass.
 */
describe('E2E Installation Import Job Report', () => {
  beforeEach(async () => {
    await ImportTestHelpers.reset()
  })

  function report(actor: IsolatedWorkspace, id: string): supertest.Test {
    return supertest(kernel.server)
      .get(`${BASE}/jobs/${id}/report`)
      .set('Cookie', actor.member.cookies)
      .set('x-workspace', actor.workspace.slug)
  }

  it('the report of one environment is not readable from the other', async () => {
    const { alpha, beta } = await createIsolatedPair('import-job', [
      'USE_INSTALLATION_IMPORT',
    ])
    const jobId = await ImportTestHelpers.seedJob(alpha)

    const own = await report(alpha, jobId)

    expect(own.statusCode).toBe(200)
    expect(own.body.rows[0].message).toContain('529.982.247-25')

    for (const id of [jobId, MISSING, 'nao-e-id']) {
      const other = await report(beta, id)
      expect(`${other.statusCode} ${other.body.code}`, id).toBe(
        '404 IMPORT_JOB_NOT_FOUND',
      )
    }
  })

  it('a blank id is 422', async () => {
    const { alpha } = await createIsolatedPair('import-job', [
      'USE_INSTALLATION_IMPORT',
    ])

    const response = await report(alpha, '%20')

    expect(`${response.statusCode} ${response.body.code}`).toBe(
      '422 VALIDATION_ERROR',
    )
  })
})
