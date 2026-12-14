import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

const FILE_ID = '1AbCdEfGhIjKlMnOpQrStUv'

describe('E2E Row Google Drive Insert Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('POST /tables/:slug/rows/google-drive', () => {
    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/tables/products/rows/google-drive')
        .send({ accessToken: 't', fileIds: [FILE_ID] })

      expect(response.statusCode).toBe(401)
    })

    it('answers 422 for a body without files or with an id outside the Drive pattern', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedTable({ owner: user._id })

      const empty = await supertest(kernel.server)
        .post('/tables/products/rows/google-drive')
        .set('Cookie', cookies)
        .send({ accessToken: 't', fileIds: [] })
      const traversal = await supertest(kernel.server)
        .post('/tables/products/rows/google-drive')
        .set('Cookie', cookies)
        .send({ accessToken: 't', fileIds: ['../../etc/passwd'] })

      expect(empty.statusCode).toBe(422)
      expect(traversal.statusCode).toBe(422)
    })

    it('answers 422 GOOGLE_DRIVE_MAPPING_REQUIRED for a table that did not map the title', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedTable({ owner: user._id })

      const response = await supertest(kernel.server)
        .post('/tables/products/rows/google-drive')
        .set('Cookie', cookies)
        .send({ accessToken: 't', fileIds: [FILE_ID] })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('GOOGLE_DRIVE_MAPPING_REQUIRED')
    })

    it('answers 404 for a table that does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/tables/nao-existe/rows/google-drive')
        .set('Cookie', cookies)
        .send({ accessToken: 't', fileIds: [FILE_ID] })

      expect(response.statusCode).toBe(404)
    })
  })
})
