import { AREA_CAPABILITY, ROLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
  createOutsider,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedUserGroup } from '#tests/user-seed-fixtures'

describe('E2E UserGroup Paginated Controller', () => {
  beforeEach(() => resetSuite())

  describe('GET /user-group/paginated', () => {
    it('must return the paginated list of groups', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/user-group/paginated')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toBeDefined()
      expect(response.body.meta).toBeDefined()
    })

    it('must return trashed on each trash item', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()

      await seedUserGroup({
        name: 'Owner',
        slug: 'owner',
        permissions,
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .get('/user-group/paginated?trashed=true')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      // Without `trashed` declared in the response Fastify erased the field and the
      // trash listing offered "send to trash" again.
      expect(response.body.data[0].trashed).toBe(true)
      expect(response.body.data[0].trashedAt).toBeDefined()
    })

    it('pages by perPage and computes the last page', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/user-group/paginated')
        .query({ perPage: 2, page: 1 })
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toHaveLength(2)
      expect(response.body.meta.lastPage).toBe(
        Math.max(1, Math.ceil(response.body.meta.total / 2)),
      )
    })

    it.each([{ perPage: 101 }, { page: 0 }])(
      'answers 422 VALIDATION_ERROR for the query %o',
      async (query) => {
        const { cookies } = await createAuthenticatedUser()

        const response = await supertest(kernel.server)
          .get('/user-group/paginated')
          .query(query)
          .set('Cookie', cookies)

        expect(response.statusCode).toBe(422)
        expect(response.body.code).toBe('VALIDATION_ERROR')
      },
    )

    it('answers 403 FORBIDDEN to whom lacks MANAGE_USER_GROUPS', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/user-group/paginated')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FORBIDDEN')
    })

    it('hides the MASTER group from whoever manages groups without being MASTER', async () => {
      const master = await createAuthenticatedUser()
      const manager = await createAuthenticatedUserInGroup({
        groupSlug: 'GESTOR_DE_GRUPOS',
        groupName: 'Gestor de grupos',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USER_GROUPS],
      })

      const list = await supertest(kernel.server)
        .get('/user-group/paginated')
        .query({ perPage: 100 })
        .set('Cookie', manager.cookies)
      const all = await supertest(kernel.server)
        .get('/user-group/paginated')
        .query({ perPage: 100 })
        .set('Cookie', master.cookies)

      expect(list.statusCode).toBe(200)
      expect(
        list.body.data.map((group: { slug: string }) => group.slug),
      ).not.toContain(ROLE.MASTER)
      expect(all.body.meta.total).toBe(list.body.meta.total + 1)
    })
  })
})
