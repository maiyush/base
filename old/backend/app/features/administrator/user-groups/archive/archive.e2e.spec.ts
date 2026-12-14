import { ROLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import {
  installationGroup,
  seedUser,
  seedUserGroup,
} from '#tests/user-seed-fixtures'

describe('E2E UserGroup Send To Trash Controller', () => {
  beforeEach(() => resetSuite())

  describe('PATCH /user-group/:_id/archive', () => {
    it('must send the group to the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const group = await seedUserGroup()

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group._id}/archive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
    })

    // Trashing twice is a 409 of state; only a missing group is the 404.
    it('answers a group already in the trash with 409 USER_GROUP_ALREADY_ARCHIVED', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserGroup({ trashed: true })

      const again = await supertest(kernel.server)
        .patch(`/user-group/${group._id}/archive`)
        .set('Cookie', cookies)
      const missing = await supertest(kernel.server)
        .patch('/user-group/507f1f77bcf86cd799439011/archive')
        .set('Cookie', cookies)

      expect(again.statusCode).toBe(409)
      expect(again.body.code).toBe('USER_GROUP_ALREADY_ARCHIVED')
      expect(missing.statusCode).toBe(404)
      expect(missing.body.code).toBe('USER_GROUP_NOT_FOUND')
    })

    it('answers 409 GROUP_HAS_USERS and keeps the group active', async () => {
      const { cookies } = await createAuthenticatedUser()
      const { group } = await seedUser({
        groupName: 'Com membros',
        groupSlug: 'com-membros',
        email: 'membro@lowcodejs.test',
      })

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group._id}/archive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('GROUP_HAS_USERS')
      const stored = await stores.userGroups
        .collection()
        .findOne({ _id: group._id })
      expect(stored?.trashed).toBe(false)
    })

    it('answers 403 SYSTEM_GROUP_PROTECTED for a system group', async () => {
      const { cookies } = await createAuthenticatedUser()
      const registered = await installationGroup(ROLE.REGISTERED)

      const response = await supertest(kernel.server)
        .patch(`/user-group/${registered._id.toString()}/archive`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('SYSTEM_GROUP_PROTECTED')
    })

    it('answers 403 to whom lacks MANAGE_USER_GROUPS and keeps the group active', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()
      const group = await seedUserGroup()

      const response = await supertest(kernel.server)
        .patch(`/user-group/${group._id}/archive`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
      const stored = await stores.userGroups
        .collection()
        .findOne({ _id: group._id })
      expect(stored?.trashed).toBe(false)
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .patch('/user-group/nao-e-um-id/archive')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server).patch(
        '/user-group/x/archive',
      )
      expect(response.statusCode).toBe(401)
    })
  })
})
