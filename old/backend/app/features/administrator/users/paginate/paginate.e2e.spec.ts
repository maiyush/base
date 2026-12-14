import { AREA_CAPABILITY } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  cleanDatabase,
  createAuthenticatedUser,
  createIsolatedWorkspace,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { seedUser } from '#tests/user-seed-fixtures'
import {
  makeIsolationPair,
  resetIsolationSuite,
} from '#tests/workspace-isolation-fixtures'

describe('E2E User Paginated Controller', () => {
  beforeEach(() => resetSuite())

  describe('GET /users/paginated', () => {
    it('must return the paginated list of users', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()

      await seedUser({
        groupName: 'Customer',
        groupSlug: 'customer',
        groupPermissions: permissions,
        name: 'John Doe',
        email: 'john@example.com',
        password: 'password123',
      })

      const response = await supertest(kernel.server)
        .get('/users/paginated')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toBeDefined()
      expect(response.body.meta).toBeDefined()
      expect(response.body.meta.total).toBeGreaterThanOrEqual(1)
    })

    it('order-group sorts by the group name, ignoring case', async () => {
      // The group name comes from another collection (and maybe another
      // plane): it is read by `$in` through the group's own collection, never
      // by `$lookup` (`backend-fastify.md` §4).
      const { cookies, permissions } = await createAuthenticatedUser()
      await seedUser({
        groupName: 'zeladoria',
        groupSlug: 'zeladoria',
        groupPermissions: permissions,
        name: 'Zelia',
        email: 'zelia@example.com',
      })
      await seedUser({
        groupName: 'Almoxarifado',
        groupSlug: 'almoxarifado',
        groupPermissions: permissions,
        name: 'Almir',
        email: 'almir@example.com',
      })

      const emailsBy = async (direction: string): Promise<string[]> => {
        const response = await supertest(kernel.server)
          .get(`/users/paginated?order-group=${direction}`)
          .set('Cookie', cookies)
        expect(response.statusCode).toBe(200)
        return response.body.data
          .map((item: { email: string }) => item.email)
          .filter((email: string) =>
            ['zelia@example.com', 'almir@example.com'].includes(email),
          )
      }

      expect(await emailsBy('asc')).toEqual([
        'almir@example.com',
        'zelia@example.com',
      ])
      expect(await emailsBy('desc')).toEqual([
        'zelia@example.com',
        'almir@example.com',
      ])
    })

    it('must return trashed on each trash item', async () => {
      const { cookies, permissions } = await createAuthenticatedUser()

      await seedUser({
        groupName: 'Customer',
        groupSlug: 'customer',
        groupPermissions: permissions,
        name: 'John Doe',
        email: 'john@example.com',
        password: 'password123',
        trashed: true,
      })

      const response = await supertest(kernel.server)
        .get('/users/paginated?trashed=true')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBe(1)
      // Without `trashed` declared in the response Fastify erased the field and the
      // trash listing offered "send to trash" again.
      expect(response.body.data[0].trashed).toBe(true)
      expect(response.body.data[0].trashedAt).toBeDefined()
    })

    it.each([
      { perPage: 101 },
      { page: 0 },
      { status: 'X' },
      { 'order-name': 'up' },
    ])('answers 422 VALIDATION_ERROR for the query %o', async (query) => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/users/paginated')
        .query(query)
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    })
  })

  /**
   * It was the **only** `/users` route without a capability guard, and the listing is the
   * widest surface of the four: name, e-mail, group and status. Any
   * account omitted the `x-workspace` header, fell into the installation plane — where
   * the per-member cut does not apply, because there the whole installation is the
   * right answer — and read the accounts of all environments.
   */
  describe('cut by capability and by plane', () => {
    beforeEach(() => cleanDatabase())

    it('an account without MANAGE_USERS does not list the installation accounts', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'users-sem-capacidade',
        permissionSlugs: [],
      })

      const response = await supertest(kernel.server)
        .get('/users/paginated')
        .set('Cookie', alpha.member.cookies)

      expect(response.statusCode).toBe(403)
    })

    it('a member with MANAGE_USERS in the environment sees only its members', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'users-alpha',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USERS],
      })
      const beta = await createIsolatedWorkspace({
        slug: 'users-beta',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USERS],
      })

      const response = await supertest(kernel.server)
        .get('/users/paginated')
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)

      expect(response.statusCode).toBe(200)
      const emails = response.body.data.map(
        (item: { email: string }) => item.email,
      )
      expect(emails).toContain(alpha.member.user.email)
      expect(emails).not.toContain(beta.member.user.email)
    })

    it('sorting by group inside the environment returns the members, not an empty page', async () => {
      // Sorting by group is the only one that goes through `aggregate`, and
      // its `$match` did not go through the filters' cast: the `$in` of ids as
      // text that cuts the plane matched zero accounts, and the page came empty
      // with the right `total`.
      const alpha = await createIsolatedWorkspace({
        slug: 'users-alpha-por-grupo',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USERS],
      })

      const response = await supertest(kernel.server)
        .get('/users/paginated?order-group=asc')
        .set('Cookie', alpha.member.cookies)
        .set('x-workspace', alpha.workspace.slug)

      expect(response.statusCode).toBe(200)
      expect(response.body.meta.total).toBeGreaterThanOrEqual(1)
      expect(response.body.data).toHaveLength(response.body.meta.total)
      const emails = response.body.data.map(
        (item: { email: string }) => item.email,
      )
      expect(emails).toContain(alpha.member.user.email)
    })

    it('the same member, without the header, does not reach the accounts of the other environments', async () => {
      const alpha = await createIsolatedWorkspace({
        slug: 'users-alpha-sem-header',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USERS],
      })
      const beta = await createIsolatedWorkspace({
        slug: 'users-beta-sem-header',
        permissionSlugs: [AREA_CAPABILITY.MANAGE_USERS],
      })

      // Their capability lives in the **environment** group; the installation plane
      // resolves the closure through the account's group, which does not have it.
      const response = await supertest(kernel.server)
        .get('/users/paginated')
        .set('Cookie', alpha.member.cookies)

      expect(response.statusCode).toBe(403)
      expect(JSON.stringify(response.body)).not.toContain(
        beta.member.user.email,
      )
    })
  })
})

describe('E2E Isolation between environments', () => {
  beforeEach(resetIsolationSuite)

  /**
   * Each case here closes a leak that existed: they are models that were left without the
   * `ScopedCollection` scope and paths that resolved the plane on their own.
   * Without that scope there is no safety net; the regression comes back silently.
   */
  it('the accounts listing does not show who only exists in the other environment', async () => {
    const { alpha, beta } = await makeIsolationPair()

    const response = await supertest(kernel.server)
      .get('/users/paginated')
      .set('Cookie', alpha.member.cookies)
      .set('x-workspace', alpha.workspace.slug)

    expect(response.statusCode).toBe(200)
    const emails = response.body.data.map(
      (user: { email: string }) => user.email,
    )
    expect(emails).toContain(alpha.member.user.email)
    expect(emails).not.toContain(beta.member.user.email)
  })
})
