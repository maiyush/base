import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetTableSuite } from '#tests/database-fixtures'
import { seedTable } from '#tests/table-seed-fixtures'

describe('E2E Row Google Drive Document Create Controller', () => {
  beforeEach(async () => {
    await resetTableSuite({ dynamic: true })
  })

  describe('POST /tables/:slug/rows/google-drive/documents', () => {
    it('answers 422 for an unknown document kind', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedTable({ owner: user._id })

      const response = await supertest(kernel.server)
        .post('/tables/products/rows/google-drive/documents')
        .set('Cookie', cookies)
        .send({ accessToken: 't', title: 'Ata', kind: 'video' })

      expect(response.statusCode).toBe(422)
    })

    it('answers 422 GOOGLE_DRIVE_MAPPING_REQUIRED for a table that did not map the title', async () => {
      const { cookies, user } = await createAuthenticatedUser()
      await seedTable({ owner: user._id })

      const response = await supertest(kernel.server)
        .post('/tables/products/rows/google-drive/documents')
        .set('Cookie', cookies)
        .send({ accessToken: 't', title: 'Ata', kind: 'document' })

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('GOOGLE_DRIVE_MAPPING_REQUIRED')
    })
  })
})
