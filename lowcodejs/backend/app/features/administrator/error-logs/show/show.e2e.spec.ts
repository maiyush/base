import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E ErrorLog Show Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.errorLogs)
  })

  describe('GET /error-logs/:id', () => {
    it('must return the open error record', async () => {
      const { cookies, user } = await createAuthenticatedUser()

      const errorLog = await stores.errorLogs.collection().insertOne({
        statusCode: 500,
        message: 'Erro interno do servidor',
        cause: 'SERVER_ERROR',
        method: 'POST',
        url: '/tables/clientes/rows',
        user: user._id,
        errors: { name: 'Campo obrigatório' },
      })

      const response = await supertest(kernel.server)
        .get(`/error-logs/${errorLog.insertedId.toHexString()}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body._id).toBe(String(errorLog.insertedId))
      expect(response.body.statusCode).toBe(500)
      expect(response.body.cause).toBe('SERVER_ERROR')
      expect(response.body.resolved).toBe(false)
      expect(response.body.errors).toEqual({ name: 'Campo obrigatório' })
      // `show` populates `user` like `paginated`: without that the detail
      // received the id as text and showed "()" in place of name and e-mail.
      expect(response.body.user).toMatchObject({
        _id: String(user._id),
        name: user.name,
        email: user.email,
      })
    })

    it('must also return the already resolved record', async () => {
      const { cookies } = await createAuthenticatedUser()

      const errorLog = await stores.errorLogs.collection().insertOne({
        statusCode: 404,
        message: 'Não encontrado',
        method: 'GET',
        url: '/tables/inexistente',
        resolved: true,
        resolvedAt: new Date(),
      })

      const response = await supertest(kernel.server)
        .get(`/error-logs/${errorLog.insertedId.toHexString()}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.resolved).toBe(true)
      expect(response.body.resolvedAt).toBeDefined()
      expect(response.body.user).toBeNull()
    })

    it('must return 404 when the record does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/error-logs/68b0000000000000000000ff')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('ERROR_LOG_NOT_FOUND')
    })
  })
})
