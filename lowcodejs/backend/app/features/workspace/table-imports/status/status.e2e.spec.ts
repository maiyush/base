import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { upload } from '#tests/table-import-api-fixtures'

describe('E2E Table File Import Status Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.tableImports.collection().deleteMany({})
  })

  describe('GET /tables/imports/:importId', () => {
    it('returns zeroed progress before the commit', async () => {
      const { cookies } = await createAuthenticatedUser()

      const uploaded = await upload(cookies).expect(201)

      const response = await supertest(kernel.server)
        .get(`/tables/imports/${uploaded.body.importId}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.status).toBe('PENDING')
      expect(response.body.step).toBeNull()
      expect(response.body.tableSlug).toBeNull()
    })

    it('404 FILE_IMPORT_NOT_FOUND for a non-existent session', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/tables/imports/507f1f77bcf86cd799439011')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FILE_IMPORT_NOT_FOUND')
    })

    it('404 for the session of another user', async () => {
      const owner = await createAuthenticatedUser()
      const uploaded = await upload(owner.cookies).expect(201)
      const stranger = await createAuthenticatedUser({
        email: 'outro@lowcodejs.test',
      })

      const response = await supertest(kernel.server)
        .get(`/tables/imports/${uploaded.body.importId}`)
        .set('Cookie', stranger.cookies)

      expect(response.statusCode).toBe(404)
    })

    it('403 for whoever does not have CREATE_TABLE', async () => {
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/tables/imports/507f1f77bcf86cd799439011')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/tables/imports/507f1f77bcf86cd799439011',
      )

      expect(response.statusCode).toBe(401)
    })

    it('422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/tables/imports/nao-e-id')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })
  })
})
