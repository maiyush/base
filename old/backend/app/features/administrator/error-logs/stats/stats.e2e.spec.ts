import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { DAY_MS } from '#tests/time-fixtures'

/**
 * The cards of the `/error-logs` screen only counted the loaded page
 * ("(pagina)"). The route aggregates over the whole filter result, with the same
 * filters and the same access yardstick as `paginated`.
 */
describe('E2E ErrorLog Stats Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.errorLogs)
  })

  /**
   * Six logs: today a 500, a 404 and a resolved 422; three days ago a 503
   * and a 400; and an anonymous 500 from today, which the filter (no anonymous log) removes from
   * every count.
   */
  async function seedErrorLogs(userId: string): Promise<void> {
    await stores.errorLogs.collection().deleteMany({})

    const now = new Date()
    const old = new Date(now.getTime() - 3 * DAY_MS)
    const base = {
      cause: 'SERVER_ERROR',
      method: 'GET',
      url: '/tables/clientes/rows',
      user: userId,
      errors: null,
    }

    await stores.errorLogs.collection().insertMany([
      { ...base, statusCode: 500, message: 'Falha hoje', createdAt: now },
      { ...base, statusCode: 404, message: 'Sumiu hoje', createdAt: now },
      {
        ...base,
        statusCode: 422,
        message: 'Invalido hoje',
        resolved: true,
        createdAt: now,
      },
      { ...base, statusCode: 503, message: 'Falha antiga', createdAt: old },
      { ...base, statusCode: 400, message: 'Pedido antigo', createdAt: old },
      {
        ...base,
        user: null,
        statusCode: 500,
        message: 'Sem usuario',
        createdAt: now,
      },
    ])
  }

  describe('GET /error-logs/stats', () => {
    it('aggregates total, today, server and client over the whole result', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedErrorLogs(user._id)

      const response = await supertest(kernel.server)
        .get('/error-logs/stats')
        .query({ timeZone: 'America/Sao_Paulo' })
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body).toEqual({
        total: 5,
        today: 3,
        server: 2,
        client: 3,
      })
    })

    it('applies the same filters as the paginated listing', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedErrorLogs(user._id)

      const open = await supertest(kernel.server)
        .get('/error-logs/stats')
        .query({ resolved: 'false' })
        .set('Cookie', cookies)

      expect(open.statusCode).toBe(200)
      expect(open.body).toEqual({
        total: 4,
        today: 2,
        server: 2,
        client: 2,
      })

      // The same filter on the listing returns the same total.
      const paginated = await supertest(kernel.server)
        .get('/error-logs/paginated')
        .query({ resolved: 'false' })
        .set('Cookie', cookies)
      expect(paginated.statusCode).toBe(200)
      expect(paginated.body.meta.total).toBe(open.body.total)

      const byStatus = await supertest(kernel.server)
        .get('/error-logs/stats')
        .query({ statuses: '500,503' })
        .set('Cookie', cookies)

      expect(byStatus.statusCode).toBe(200)
      expect(byStatus.body).toEqual({
        total: 2,
        today: 1,
        server: 2,
        client: 0,
      })

      const byDate = await supertest(kernel.server)
        .get('/error-logs/stats')
        .query({
          'date-from': new Date(Date.now() - DAY_MS).toISOString(),
        })
        .set('Cookie', cookies)

      expect(byDate.statusCode).toBe(200)
      expect(byDate.body.total).toBe(3)
      expect(byDate.body.today).toBe(3)
    })

    it('an unknown time zone falls back to the instance one instead of failing', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedErrorLogs(user._id)

      const response = await supertest(kernel.server)
        .get('/error-logs/stats')
        .query({ timeZone: 'Nao/Existe' })
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.total).toBe(5)
    })

    it('must require authentication', async () => {
      const response = await supertest(kernel.server).get('/error-logs/stats')

      expect(response.statusCode).toBe(401)
    })

    it('refuses whoever is neither MASTER nor ADMINISTRATOR', async () => {
      const { cookies } = await createAuthenticatedUserInGroup({
        groupSlug: 'leitor-erros',
        groupName: 'Leitor de erros',
        permissionSlugs: [],
        email: 'leitor-erros@lowcodejs.test',
      })

      const response = await supertest(kernel.server)
        .get('/error-logs/stats')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(403)
    })
  })
})
