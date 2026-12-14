import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedKanbanTable } from '#tests/table-seed-fixtures'

describe('E2E AI Access List Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.aiAccesses.collection().deleteMany({})
  })

  describe('GET /tables/:slug/ai-access', () => {
    it('lists without the secret nor the hash, only the prefix', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedKanbanTable(user._id)
      const created = await supertest(kernel.server)
        .post('/tables/quadro/ai-access')
        .set('Cookie', cookies)
        .send({ label: 'Claude no board', expiresInDays: 30 })
      expect(created.statusCode).toBe(201)
      const secret = String(created.body.secret)

      const response = await supertest(kernel.server)
        .get('/tables/quadro/ai-access')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toHaveLength(1)
      // The listing exists for the person to recognize the credential, not to
      // recover it: neither the secret nor the hash leaves here.
      expect(JSON.stringify(response.body)).not.toContain(secret)
      expect(response.body.data[0].tokenHash).toBeUndefined()
      expect(secret.startsWith(response.body.data[0].tokenPrefix)).toBe(true)
    })

    it('only the credentials of the caller', async () => {
      // Administering the board is not administering the agent of others.
      const owner = await createAuthenticatedUser()
      await seedKanbanTable(owner.user._id)
      const created = await supertest(kernel.server)
        .post('/tables/quadro/ai-access')
        .set('Cookie', owner.cookies)
        .send({ label: 'Do dono', expiresInDays: 30 })
      expect(created.statusCode).toBe(201)
      const other = await createAuthenticatedUser({
        email: 'outro@lowcodejs.test',
      })

      const response = await supertest(kernel.server)
        .get('/tables/quadro/ai-access')
        .set('Cookie', other.cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toHaveLength(0)
    })

    it('404 TABLE_NOT_FOUND to whom reaches the table by no action', async () => {
      const { user } = await createAuthenticatedUser()
      await seedKanbanTable(user._id)
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/tables/quadro/ai-access')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('TABLE_NOT_FOUND')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/tables/quadro/ai-access',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The listing in the API suite (AI-01): the new credential shows up unused and without
 * revocation, the revoked one stays listed with the date, and a board that does not
 * exist is 404.
 */
describe('E2E AI Access List lifecycle', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
    await stores.aiAccesses.collection().deleteMany({})
  })

  it('new without use; revoked stays listed with the date; non-existent board 404', async () => {
    const { cookies, user } = await createAuthenticatedUser()
    await seedKanbanTable(user._id)
    const created = await supertest(kernel.server)
      .post('/tables/quadro/ai-access')
      .set('Cookie', cookies)
      .send({ label: 'agente' })
    const list = (slug = 'quadro'): supertest.Test =>
      supertest(kernel.server)
        .get(`/tables/${slug}/ai-access`)
        .set('Cookie', cookies)

    const fresh = await list()
    const revoked = await supertest(kernel.server)
      .delete(`/tables/quadro/ai-access/${created.body._id}`)
      .set('Cookie', cookies)
    const after = await list()
    const missing = await list('nao-existe-ai')

    expect(fresh.body.data[0]).toMatchObject({
      label: 'agente',
      revokedAt: null,
      usageCount: 0,
    })
    expect(revoked.body).toMatchObject({
      _id: created.body._id,
      revokedAt: expect.any(String),
    })
    expect(after.body.data[0].revokedAt).toBeTruthy()
    expect(`${missing.statusCode} ${missing.body.code}`).toBe(
      '404 TABLE_NOT_FOUND',
    )
  })
})
