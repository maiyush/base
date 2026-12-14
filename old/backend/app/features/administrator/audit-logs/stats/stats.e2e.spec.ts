import { LOGGER_ACTION_TYPE, LOGGER_OBJECT_TYPE } from '@lowcodejs/shared'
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
 * The cards of the `/logs` screen only counted the loaded page ("(pagina)"). The
 * route aggregates over the whole filter result, with the same filters and the
 * same access yardstick as `paginated`.
 */
describe('E2E Logger Stats Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.loggers)
  })

  /**
   * Five logs: two from today (CREATE, UPDATE), two from three days ago
   * (CREATE, DELETE) and a VIEW from today, which the default `AUDIT_LOG_ACTIONS`
   * turns off and therefore enters no count at all.
   */
  async function seedLogs(userId: string): Promise<void> {
    // The helper sign-in may also have written a log; the spec counts only its own.
    await stores.loggers.collection().deleteMany({})

    const now = new Date()
    const old = new Date(now.getTime() - 3 * DAY_MS)
    const base = {
      url: '/tables/clientes/rows',
      user: userId,
      object: LOGGER_OBJECT_TYPE.ROW,
      object_id: 'row-1',
      content: null,
    }

    await stores.loggers.collection().insertMany([
      { ...base, action: LOGGER_ACTION_TYPE.CREATE, createdAt: now },
      { ...base, action: LOGGER_ACTION_TYPE.UPDATE, createdAt: now },
      { ...base, action: LOGGER_ACTION_TYPE.CREATE, createdAt: old },
      { ...base, action: LOGGER_ACTION_TYPE.DELETE, createdAt: old },
      { ...base, action: LOGGER_ACTION_TYPE.VIEW, createdAt: now },
    ])
  }

  describe('GET /logs/stats', () => {
    it('aggregates total, today and per action over the whole result', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedLogs(user._id)

      const response = await supertest(kernel.server)
        .get('/logs/stats')
        .query({ timeZone: 'America/Sao_Paulo' })
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.total).toBe(4)
      expect(response.body.today).toBe(2)
      expect(response.body.byAction).toEqual({
        [LOGGER_ACTION_TYPE.CREATE]: 2,
        [LOGGER_ACTION_TYPE.UPDATE]: 1,
        [LOGGER_ACTION_TYPE.DELETE]: 1,
      })
    })

    it('applies the same filters as the paginated listing', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedLogs(user._id)

      const byAction = await supertest(kernel.server)
        .get('/logs/stats')
        .query({ actions: LOGGER_ACTION_TYPE.CREATE })
        .set('Cookie', cookies)

      expect(byAction.statusCode).toBe(200)
      expect(byAction.body.total).toBe(2)
      expect(byAction.body.today).toBe(1)
      expect(byAction.body.byAction).toEqual({
        [LOGGER_ACTION_TYPE.CREATE]: 2,
      })

      // The same filter on the listing returns the same total.
      const paginated = await supertest(kernel.server)
        .get('/logs/paginated')
        .query({ actions: LOGGER_ACTION_TYPE.CREATE })
        .set('Cookie', cookies)
      expect(paginated.statusCode).toBe(200)
      expect(paginated.body.meta.total).toBe(byAction.body.total)

      const byDate = await supertest(kernel.server)
        .get('/logs/stats')
        .query({
          'date-from': new Date(Date.now() - DAY_MS).toISOString(),
        })
        .set('Cookie', cookies)

      expect(byDate.statusCode).toBe(200)
      expect(byDate.body.total).toBe(2)
      expect(byDate.body.today).toBe(2)
    })

    it('an unknown time zone falls back to the instance one instead of failing', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedLogs(user._id)

      const response = await supertest(kernel.server)
        .get('/logs/stats')
        .query({ timeZone: 'Nao/Existe' })
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.total).toBe(4)
    })

    it('must require authentication', async () => {
      const response = await supertest(kernel.server).get('/logs/stats')

      expect(response.statusCode).toBe(401)
    })

    it('refuses whoever is neither MASTER nor ADMINISTRATOR', async () => {
      const { cookies } = await createAuthenticatedUserInGroup({
        groupSlug: 'leitor-logs',
        groupName: 'Leitor de logs',
        permissionSlugs: [],
        email: 'leitor-logs@lowcodejs.test',
      })

      const response = await supertest(kernel.server)
        .get('/logs/stats')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(403)
    })
  })
})
