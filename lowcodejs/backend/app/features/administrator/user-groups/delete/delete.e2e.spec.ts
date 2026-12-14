import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'
import { seedUser, seedUserGroup } from '#tests/user-seed-fixtures'

describe('E2E UserGroup Delete Controller', () => {
  beforeEach(() => resetSuite())

  describe('DELETE /user-group/:_id', () => {
    it('must delete the group in the trash', async () => {
      const { cookies } = await createAuthenticatedUser()

      const group = await seedUserGroup({ trashed: true })

      const response = await supertest(kernel.server)
        .delete(`/user-group/${group._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(204)
    })

    // Deleted for good only from the trash: an active group is a 409 of state.
    it('answers 409 USER_GROUP_NOT_ARCHIVED for a group out of the trash', async () => {
      const { cookies } = await createAuthenticatedUser()
      const group = await seedUserGroup({ trashed: false })

      const response = await supertest(kernel.server)
        .delete(`/user-group/${group._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('USER_GROUP_NOT_ARCHIVED')
      expect(
        await stores.userGroups.collection().countDocuments({ _id: group._id }),
      ).toBe(1)
    })

    it('answers 409 GROUP_HAS_USERS and keeps the group', async () => {
      const { cookies } = await createAuthenticatedUser()
      const { group } = await seedUser({
        groupName: 'Com membros',
        groupSlug: 'com-membros',
        email: 'membro@lowcodejs.test',
      })
      await stores.userGroups
        .collection()
        .updateOne(
          { _id: group._id },
          { $set: { trashed: true, trashedAt: new Date() } },
        )

      const response = await supertest(kernel.server)
        .delete(`/user-group/${group._id}`)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('GROUP_HAS_USERS')
      expect(
        await stores.userGroups.collection().countDocuments({ _id: group._id }),
      ).toBe(1)
    })

    it('answers 403 to whom lacks MANAGE_USER_GROUPS and keeps the group', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()
      const group = await seedUserGroup({ trashed: true })

      const response = await supertest(kernel.server)
        .delete(`/user-group/${group._id}`)
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
      expect(
        await stores.userGroups.collection().countDocuments({ _id: group._id }),
      ).toBe(1)
    })

    it('answers 422 VALIDATION_ERROR for a malformed id', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .delete('/user-group/nao-e-um-id')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('must return 401 without authentication', async () => {
      const response = await supertest(kernel.server).delete('/user-group/x')
      expect(response.statusCode).toBe(401)
    })

    it('answers 404 USER_GROUP_NOT_FOUND for an id that does not exist', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .delete('/user-group/507f1f77bcf86cd799439011')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('USER_GROUP_NOT_FOUND')
    })

    it('the deleted group vanishes from the detail and from the encompasses of whoever encompassed it', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()
      const child = await seedUserGroup({
        name: 'Filho',
        permissions,
        trashed: true,
      })
      const parent = await stores.userGroups.create({
        name: 'Pai',
        slug: 'pai',
        permissions,
        encompasses: [child._id],
      })

      await supertest(kernel.server)
        .delete(`/user-group/${child._id}`)
        .set('Cookie', cookies)
        .expect(204)

      const show = await supertest(kernel.server)
        .get(`/user-group/${child._id}`)
        .set('Cookie', cookies)
      expect(show.statusCode).toBe(404)
      expect(show.body.code).toBe('USER_GROUP_NOT_FOUND')
      const stored = await stores.userGroups
        .collection()
        .findOne({ _id: parent._id })
      expect((stored?.encompasses ?? []).map(String)).not.toContain(child._id)
    })
  })
})
