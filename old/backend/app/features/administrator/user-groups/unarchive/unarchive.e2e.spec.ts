import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUserGroup } from '#tests/user-seed-fixtures'

describe('E2E UserGroup Remove From Trash Controller', () => {
  beforeEach(() => resetSuite())

  describe('PATCH /user-group/:_id/unarchive', () => {
    it('must restore the group from the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const group = await seedUserGroup({ trashed: true })

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group._id}/unarchive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
    })

    // Restoring an active group is a 409 of state; only a missing group is
    // the 404.
    it('answers an active group with 409 USER_GROUP_NOT_ARCHIVED', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserGroup()

      const active = await supertest(kernel.server)
        .patch(`/user-group/${group._id}/unarchive`)
        .set('Cookie', cookies)
      const missing = await supertest(kernel.server)
        .patch('/user-group/507f1f77bcf86cd799439011/unarchive')
        .set('Cookie', cookies)

      expect(active.statusCode).toBe(409)
      expect(active.body.code).toBe('USER_GROUP_NOT_ARCHIVED')
      expect(missing.statusCode).toBe(404)
      expect(missing.body.code).toBe('USER_GROUP_NOT_FOUND')
    })

    it('answers 403 to whom lacks MANAGE_USER_GROUPS and keeps it in the trash', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()
      const group = await seedUserGroup({ trashed: true })

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group._id}/unarchive`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
      const stored = await stores.userGroups
        .collection()
        .findOne({ _id: group._id })
      expect(stored?.trashed).toBe(true)
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/user-group/nao-e-um-id/unarchive')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server).patch(
        '/user-group/x/unarchive',
      )
      expect(response.statusCode).toBe(401)
    })
  })
})
