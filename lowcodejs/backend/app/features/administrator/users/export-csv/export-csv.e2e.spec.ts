import supertest from 'supertest'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { seedUser } from '#tests/user-seed-fixtures'

describe('E2E User Export CSV Controller', () => {
  beforeEach(() => resetSuite())

  describe('GET /users/exports/csv', () => {
    it('must return 401 without a token', async () => {
      const response = await supertest(kernel.server).get('/users/exports/csv')
      expect(response.statusCode).toBe(401)
    })

    it('must return CSV with the correct headers for MASTER', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()

      await seedUser({
        groupName: 'Customer',
        groupSlug: 'customer',
        groupPermissions: permissions,
        name: 'John Doe',
        email: 'john@example.com',
        password: 'password123',
      })

      const response = await supertest(kernel.server)
        .get('/users/exports/csv')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toContain('text/csv')
      expect(response.headers['content-disposition']).toContain('attachment')
      expect(response.headers['content-disposition']).toContain('usuarios-')
      expect(response.text || response.body.toString()).toContain(
        'john@example.com',
      )
    })

    it('filters by search, opens with the fixed header and carries no password column', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      await seedUser({
        groupName: 'Customer',
        groupSlug: 'customer',
        groupPermissions: permissions,
        name: 'John Doe',
        email: 'john@example.com',
      })

      const response = await supertest(kernel.server)
        .get('/users/exports/csv')
        .query({ search: 'john' })
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-disposition']).toMatch(
        /attachment; filename="usuarios-\d{4}-\d{2}-\d{2}\.csv"/,
      )
      // trim() removes the leading BOM along with the whitespace.
      const [header = ''] = response.text.trim().split(/\r?\n/)
      expect(
        header.split(/[;,]/).map((cell) => cell.replace(/"/g, '')),
      ).toEqual([
        'ID',
        'Nome',
        'E-mail',
        'Grupo',
        'Status',
        'Criado em',
        'Atualizado em',
      ])
      expect(response.text.toLowerCase()).not.toMatch(/senha|password/)
      expect(response.text).toContain('john@example.com')
      expect(response.text).not.toContain('test-')
    })

    it.each([{ status: 'BLOQUEADO' }, { 'order-name': 'x' }])(
      'answers 422 VALIDATION_ERROR for the query %o',
      async (query) => {
        const { cookies } = await createAuthenticatedUser()

        const response = await supertest(kernel.server)
          .get('/users/exports/csv')
          .query(query)
          .set('Cookie', cookies)

        expect(response.statusCode).toBe(422)
        expect(response.body.code).toBe('VALIDATION_ERROR')
      },
    )
  })
})

/**
 * Exporting is an expensive route: without a quota, a user in a loop exhausted the server for
 * everyone. The `export` policy of `start/limiter.ts` is per user
 * and shared between the export routes.
 */
describe('E2E export: quota per user', () => {
  beforeEach(async () => {
    await resetSuite()
    await resetRateLimit('export')
  })
  afterEach(() => resetRateLimit('export'))

  it('the 11th export of the same user in the minute answers 429; another user stays free', async () => {
    const first = await createAuthenticatedUser()
    const second = await createAuthenticatedUser({
      email: `outro-${Date.now()}@example.com`,
    })

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const allowed = await supertest(kernel.server)
        .get('/users/exports/csv')
        .set('Cookie', first.cookies)
      expect(allowed.statusCode).toBe(200)
    }

    const blocked = await supertest(kernel.server)
      .get('/users/exports/csv')
      .set('Cookie', first.cookies)
    const other = await supertest(kernel.server)
      .get('/users/exports/csv')
      .set('Cookie', second.cookies)

    expect(blocked.statusCode).toBe(429)
    expect(blocked.body.code).toBe('TOO_MANY_REQUESTS')
    expect(other.statusCode).toBe(200)
  })
})
