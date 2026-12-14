import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedErrorLog } from '#tests/logger-seed-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * The paginated one populated `user` with `.populate('user','name email').lean()` and
 * moved to `loadRefs` with a projection: the account comes only with `_id/name/email`,
 * never with the hash.
 */
describe('E2E Error Logs Paginated Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.errorLogs)
  })

  describe('GET /error-logs/paginated', () => {
    it('pages with the projected user and leaves the anonymous one out', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedErrorLog(user._id)
      await seedErrorLog(user._id, {
        statusCode: 404,
        message: 'Nao encontrado',
        cause: 'NOT_FOUND',
        method: 'GET',
        url: '/tables/x',
      })
      // An anonymous one stays out of the listing (the filter requires a user).
      await seedErrorLog(null, { message: 'Sem usuario' })

      const response = await supertest(kernel.server)
        .get('/error-logs/paginated?page=1&perPage=10')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBe(2)
      const withUser = response.body.data.find(
        (item: { statusCode: number }) => item.statusCode === 500,
      )
      expect(withUser.user).toMatchObject({
        _id: user._id,
        email: user.email,
      })
      expect(withUser.user).not.toHaveProperty('password')
      expect(withUser.resolved).toBe(false)
    })

    it('filters by resolved', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedErrorLog(user._id)
      await seedErrorLog(user._id, { resolved: true, resolvedAt: new Date() })

      const response = await supertest(kernel.server)
        .get('/error-logs/paginated?page=1&perPage=10&resolved=false')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBe(1)
    })

    it('403 for whoever is neither MASTER nor ADMINISTRATOR', async () => {
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/error-logs/paginated')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/error-logs/paginated',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The error history listing in the API suite (LOG-02): filters by
 * status, sorting, resolved and open, no filter brings all, and an
 * invalid query is refused.
 */
describe('E2E Error Logs Paginated filters', () => {
  beforeEach(async () => {
    await resetSuite(stores.errorLogs)
  })

  it('status, order, resolved, open, all and invalid query', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedErrorLog(user._id, { statusCode: 404, createdAt: new Date() })
    await seedErrorLog(user._id, { statusCode: 403, createdAt: new Date() })
    await seedErrorLog(user._id, {
      statusCode: 500,
      resolved: true,
      resolvedAt: new Date(),
      createdAt: new Date(),
    })
    const list = (query: Record<string, string | number>): supertest.Test =>
      supertest(kernel.server)
        .get('/error-logs/paginated')
        .query(query)
        .set('Cookie', cookies)
    const statuses = (response: supertest.Response): number[] =>
      response.body.data.map((log: { statusCode: number }) => log.statusCode)

    const only404 = await list({ statuses: '404' })
    const ordered = await list({ 'order-status': 'desc' })
    const resolved = await list({ resolved: 'true' })
    const open = await list({ resolved: 'false' })
    const all = await list({})
    const invalid = [
      await list({ page: 0 }),
      await list({ perPage: 101 }),
      await list({ resolved: 'talvez' }),
      await list({ 'order-status': 'x' }),
    ]

    expect(statuses(only404)).toEqual([404])
    expect(statuses(ordered)).toEqual([500, 404, 403])
    expect(statuses(resolved)).toEqual([500])
    expect(statuses(open).sort()).toEqual([403, 404])
    expect(all.body.meta.total).toBe(3)
    for (const response of invalid) {
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
  })
})
