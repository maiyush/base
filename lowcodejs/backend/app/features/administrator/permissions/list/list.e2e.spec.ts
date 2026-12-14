import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { PERMISSION_SEEDS } from '#database/seeders/1720448435-permissions.seed'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser, createOutsider } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Permissions List Controller', () => {
  beforeEach(() => resetSuite())

  describe('GET /permissions', () => {
    it('must list permissions successfully', async () => {
      const { cookies } = await createAuthenticatedUser()

      await stores.permissions.create({
        name: 'View Users',
        slug: 'VIEW_USERS',
        description: 'Permission to view users',
      })

      await stores.permissions.create({
        name: 'Create Users',
        slug: 'CREATE_USERS',
        description: 'Permission to create users',
      })

      const response = await supertest(kernel.server)
        .get('/permissions')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body).toBeInstanceOf(Array)
    })

    it('lists all the seeder capabilities, sorted by name', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/permissions')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      const slugs = response.body.map((p: { slug: string }) => p.slug)
      expect(slugs).toEqual(
        expect.arrayContaining(PERMISSION_SEEDS.map((seed) => seed.slug)),
      )
      expect(slugs).toContain('USE_PASSWORD_VAULT')
      const names = response.body.map((p: { name: string }) => p.name)
      expect(names).toEqual(
        [...names].sort((a: string, b: string) => a.localeCompare(b)),
      )
    })

    it('answers 403 FORBIDDEN to whom lacks MANAGE_USER_GROUPS', async () => {
      await createAuthenticatedUser()
      const outsider = await createOutsider()

      const response = await supertest(kernel.server)
        .get('/permissions')
        .set('Cookie', outsider.cookies)

      expect(response.statusCode).toBe(403)
      expect(response.body.code).toBe('FORBIDDEN')
    })

    it('answers 401 without a session', async () => {
      const response = await supertest(kernel.server).get('/permissions')

      expect(response.statusCode).toBe(401)
    })
  })
})
