import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserMetadataGroup } from '#tests/user-metadata-group-fixtures'

describe('E2E User Metadata Group Show Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.userMetadataGroups)
  })

  describe('GET /user-metadata-groups/:_id', () => {
    it('answers the group with its fields', async () => {
      const { cookies } = await createOutsider()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .get(`/user-metadata-groups/${group._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body).toMatchObject({
        _id: group._id,
        slug: 'dados-funcionais',
        fields: [{ slug: 'departamento' }],
      })
    })

    it('answers 404 USER_METADATA_GROUP_NOT_FOUND for a missing group', async () => {
      const { cookies } = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/user-metadata-groups/507f1f77bcf86cd799439011')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('USER_METADATA_GROUP_NOT_FOUND')
    })

    it('answers 422 for a malformed id', async () => {
      const { cookies } = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/user-metadata-groups/nao-e-id')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
    })
  })
})
