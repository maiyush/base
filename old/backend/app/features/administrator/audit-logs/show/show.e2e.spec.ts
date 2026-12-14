import { LOGGER_ACTION_TYPE, LOGGER_OBJECT_TYPE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedAuditLog } from '#tests/logger-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Logger Show Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.loggers)
  })

  describe('GET /logs/:_id', () => {
    it('must return the log with the user populated', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const log = await stores.loggers.collection().insertOne({
        url: '/tables/clientes/rows',
        user: user._id,
        action: LOGGER_ACTION_TYPE.CREATE,
        object: LOGGER_OBJECT_TYPE.ROW,
        object_id: 'row-1',
        content: { name: 'Fulano' },
      })

      const response = await supertest(kernel.server)
        .get(`/logs/${log.insertedId.toHexString()}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body._id).toBe(String(log.insertedId))
      expect(response.body.action).toBe(LOGGER_ACTION_TYPE.CREATE)
      expect(response.body.object_id).toBe('row-1')
      expect(response.body.content).toEqual({ name: 'Fulano' })
      expect(response.body.user.email).toBe(user.email)
    })

    it('must return 404 when the log does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/logs/68b0000000000000000000ff')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('LOGGER_NOT_FOUND')
    })

    it('must require authentication', async () => {
      const response = await supertest(kernel.server).get(
        '/logs/68b0000000000000000000ff',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The audit detail in the API suite (LOG-01): a malformed id and whoever does not
 * administer are refused.
 */
describe('E2E Logger Show refusals', () => {
  beforeEach(async () => {
    await resetSuite(stores.loggers)
  })

  it('malformed id 422 and whoever does not administer 403', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    const outsider = await createOutsider()
    const log = await seedAuditLog(user._id)

    const malformed = await supertest(kernel.server)
      .get('/logs/abc')
      .set('Cookie', cookies)
    const denied = await supertest(kernel.server)
      .get(`/logs/${String(log)}`)
      .set('Cookie', outsider.cookies)

    expect(malformed.statusCode).toBe(422)
    expect(malformed.body.code).toBe('VALIDATION_ERROR')
    expect(denied.statusCode).toBe(403)
  })
})
