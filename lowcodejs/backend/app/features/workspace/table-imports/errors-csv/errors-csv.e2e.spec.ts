import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { upload } from '#tests/table-import-api-fixtures'

describe('E2E Table File Import Errors CSV Controller', () => {
  beforeEach(async () => {
    await resetTableSuite()
    await stores.tableImports.collection().deleteMany({})
  })

  describe('GET /tables/imports/:importId/errors/csv', () => {
    it('returns the failures stored in the import as CSV', async () => {
      const { cookies } = await createAuthenticatedUser()

      const uploaded = await upload(cookies).expect(201)

      await stores.tableImports.collection().updateOne(
        { _id: uploaded.body.importId },
        {
          $set: {
            failures: [
              {
                row: 3,
                column: 'nome',
                value: '',
                reason: 'Campo obrigatório',
              },
            ],
          },
        },
      )

      const response = await supertest(kernel.server)
        .get(`/tables/imports/${uploaded.body.importId}/errors/csv`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toMatch(/text\/csv/)
      expect(response.text).toContain('Campo obrigatório')
      expect(response.text).toContain('nome')
    })

    it('404 FILE_IMPORT_NOT_FOUND for a non-existent session', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/tables/imports/507f1f77bcf86cd799439011/errors/csv')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('FILE_IMPORT_NOT_FOUND')
    })

    it('403 for whoever does not have CREATE_TABLE', async () => {
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/tables/imports/507f1f77bcf86cd799439011/errors/csv')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/tables/imports/507f1f77bcf86cd799439011/errors/csv',
      )

      expect(response.statusCode).toBe(401)
    })

    it('before the commit it only brings the header', async () => {
      const { cookies } = await createAuthenticatedUser()
      const uploaded = await upload(cookies).expect(201)

      const response = await supertest(kernel.server)
        .get(`/tables/imports/${uploaded.body.importId}/errors/csv`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toContain('text/csv')
      expect(response.text.trim()).toBe('"Linha","Campo","Valor","Motivo"')
    })

    it('422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/tables/imports/nao-e-id/errors/csv')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })
  })
})
