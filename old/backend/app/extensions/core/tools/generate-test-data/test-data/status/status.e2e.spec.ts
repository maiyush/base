import supertest from 'supertest'
import { describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { TEST_DATA } from '#tests/test-data-fixtures'

/**
 * The job status in the API suite (TOOL-03): a job that does not exist 404, a blank
 * id 422, visitor 401.
 */
describe('E2E Generate Test Data Status', () => {
  it('non-existent job 404 JOB_NOT_FOUND; blank id 422; visitor 401', async () => {
    const { cookies } = await createAuthenticatedUser()
    const status = (id: string, who: string[] = cookies): supertest.Test =>
      supertest(kernel.server)
        .get(`${TEST_DATA}/status/${id}`)
        .set('Cookie', who)

    const responses = [
      await status('nao-existe'),
      await status('%20'),
      await status('nao-existe', []),
    ]

    expect(
      responses.map(
        (response) => `${response.statusCode} ${response.body.code}`,
      ),
    ).toEqual([
      '404 JOB_NOT_FOUND',
      '422 VALIDATION_ERROR',
      '401 AUTHENTICATION_REQUIRED',
    ])
  })
})
