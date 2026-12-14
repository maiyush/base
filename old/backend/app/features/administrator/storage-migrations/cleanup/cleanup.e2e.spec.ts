import { ROLE } from '@lowcodejs/shared'
import supertest from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'

import { kernel } from '#start/kernel'
import {
  createAuthenticatedUser,
  createAuthenticatedUserInGroup,
} from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { stores } from '#tests/stores-fixtures'

describe('E2E Storage Migration Cleanup Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.storages)
  })

  describe('POST /storage/migration/cleanup', () => {
    it('400 CONFIRM_REQUIRED without confirmation', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/storage/migration/cleanup')
        .set('Cookie', cookies)
        .send({ confirm: false })

      expect(response.statusCode).toBe(400)
      expect(response.body.code).toBe('CONFIRM_REQUIRED')
    })

    it('409 CLEANUP_NOT_READY when the migration is not ready', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .post('/storage/migration/cleanup')
        .set('Cookie', cookies)
        .send({ confirm: true })

      expect(response.statusCode).toBe(409)
      expect(response.body.code).toBe('CLEANUP_NOT_READY')
    })

    it('403 for whoever is not MASTER', async () => {
      const registered = await createAuthenticatedUserInGroup({
        groupSlug: ROLE.REGISTERED,
        groupName: 'Registered',
        permissionSlugs: [],
        email: 'comum@lowcodejs.test',
      })

      const response = await supertest(kernel.server)
        .post('/storage/migration/cleanup')
        .set('Cookie', registered.cookies)
        .send({ confirm: true })

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server)
        .post('/storage/migration/cleanup')
        .send({ confirm: true })

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The migration cleanup in the API suite (MIG-01): an empty body and a confirmation
 * that is not a boolean are refused.
 */
describe('E2E Storage Migration Cleanup validation', () => {
  beforeEach(async () => {
    await resetSuite(stores.storages)
  })

  it('empty body and a confirmation that is not a boolean 422', async () => {
    const { cookies } = await createAuthenticatedUser()

    for (const body of [{}, { confirm: 'talvez' }]) {
      const response = await supertest(kernel.server)
        .post('/storage/migration/cleanup')
        .set('Cookie', cookies)
        .send(body)
      expect(response.statusCode, JSON.stringify(body)).toBe(422)
      expect(response.body.code).toBe('VALIDATION_ERROR')
    }
  })
})
