import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserMetadataGroup } from '#tests/user-metadata-group-fixtures'

describe('E2E User Metadata Group Delete Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.userMetadataGroups)
  })

  describe('DELETE /user-metadata-groups/:_id', () => {
    it('sends the group to the trash', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .delete(`/user-metadata-groups/${group._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
      const stored = await stores.userMetadataGroups
        .collection()
        .findOne({ _id: group._id })
      expect(stored?.trashed).toBe(true)
    })

    it('answers 404 for a group already in the trash', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserMetadataGroup({ trashed: true })

      const response = await supertest(kernel.server)
        .delete(`/user-metadata-groups/${group._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('USER_METADATA_GROUP_NOT_FOUND')
    })

    it('answers 403 for an account that is not MASTER and keeps the group', async () => {
      const { cookies } = await createOutsider()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .delete(`/user-metadata-groups/${group._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(403)
      const stored = await stores.userMetadataGroups
        .collection()
        .findOne({ _id: group._id })
      expect(stored?.trashed).toBe(false)
    })
  })
})
