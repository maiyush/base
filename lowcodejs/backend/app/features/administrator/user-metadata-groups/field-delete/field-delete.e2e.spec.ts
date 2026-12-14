import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserMetadataGroup } from '#tests/user-metadata-group-fixtures'

describe('E2E User Metadata Group Fields Delete Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.userMetadataGroups)
  })

  describe('DELETE /user-metadata-groups/:_id/fields/:slug', () => {
    it('removes the field from the group', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .delete(`/user-metadata-groups/${group._id}/fields/departamento`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.fields).toEqual([])
    })

    it('answers 404 for a missing field', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .delete(`/user-metadata-groups/${group._id}/fields/nada`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('USER_METADATA_FIELD_NOT_FOUND')
    })

    it('answers 403 for an account that is not MASTER and keeps the field', async () => {
      const { cookies } = await createOutsider()
      const group = await seedUserMetadataGroup()

      const response = await supertest(kernel.server)
        .delete(`/user-metadata-groups/${group._id}/fields/departamento`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(403)
      const stored = await stores.userMetadataGroups
        .collection()
        .findOne({ _id: group._id })
      expect(stored?.fields).toHaveLength(1)
    })
  })
})
