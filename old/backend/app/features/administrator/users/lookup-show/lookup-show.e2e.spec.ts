import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import { cleanDatabase, createIsolatedWorkspace } from '#tests/auth-fixtures'

/**
 * The name of an already chosen user, by the same cut as the lookup: a member of the
 * current environment. Outside of it, 404 -- the same answer as an id that does not exist.
 */
describe('E2E User Lookup Show Controller', () => {
  beforeEach(() => cleanDatabase())

  describe('GET /users/lookup/:_id', () => {
    it('returns the member name and 404 outside the environment', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'lookup-show-alpha',
        permissionSlugs: [],
      })
      const beta = await createIsolatedWorkspace({
        slug: 'lookup-show-beta',
        permissionSlugs: [],
      })

      const own = await supertest(kernel.server)
        .get(`/users/lookup/${alpha.member.user._id}`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
      expect(own.statusCode).toBe(200)
      expect(own.body).toEqual({
        _id: alpha.member.user._id,
        name: alpha.member.user.name,
      })

      const foreign = await supertest(kernel.server)
        .get(`/users/lookup/${beta.member.user._id}`)
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)
      expect(foreign.statusCode).toBe(404)

      // Without an environment the lookup is closed by id too, even for the user themselves:
      // the installation plane is not where the picker lives.
      const noHeader = await supertest(kernel.server)
        .get(`/users/lookup/${alpha.member.user._id}`)
        .set('Cookie', alpha.member.cookies)
      expect(noHeader.statusCode).toBe(404)
    })

    it('404 USER_NOT_FOUND for an id that does not exist', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'lookup-show-missing',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .get('/users/lookup/507f1f77bcf86cd799439011')
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)

      expect(response.statusCode).toBe(404)
      expect(response.body.code).toBe('USER_NOT_FOUND')
    })

    it('422 VALIDATION_ERROR for a malformed id', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'lookup-show-bad',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .get('/users/lookup/abc')
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/users/lookup/507f1f77bcf86cd799439011',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})
