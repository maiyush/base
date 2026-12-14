import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserMetadataGroup } from '#tests/user-metadata-group-fixtures'

describe('E2E User Metadata Group Update Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.userMetadataGroups)
  })

  describe('PATCH /user-metadata-groups/:_id', () => {
    it('renames the group and keeps the slug', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .patch(`/user-metadata-groups/${group._id}`)
        .set('Cookie', cookies)
        .send({ name: 'RH', active: false })

      expect(response.statusCode).toBe(200)
      expect(response.body).toMatchObject({
        name: 'RH',
        slug: 'dados-funcionais',
        active: false,
      })
    })

    it('answers 404 for a missing group', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/user-metadata-groups/507f1f77bcf86cd799439011')
        .set('Cookie', cookies)
        .send({ name: 'RH' })

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('USER_METADATA_GROUP_NOT_FOUND')
    })

    it('answers 403 for an account that is not MASTER and changes nothing', async () => {
      const { cookies } = await createOutsider()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .patch(`/user-metadata-groups/${group._id}`)
        .set('Cookie', cookies)
        .send({ name: 'RH' })

      expect(response.statusCode).toBe(403)
      const stored = await stores.userMetadataGroups
        .collection()
        .findOne({ _id: group._id })
      expect(stored?.name).toBe('Dados funcionais')
    })
  })
})
