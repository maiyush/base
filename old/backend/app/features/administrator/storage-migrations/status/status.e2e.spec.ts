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

describe('E2E Storage Migration Status Controller', () => {
  beforeEach(async () => {
    await resetSuite(stores.storages)
  })

  describe('GET /storage/migration/status', () => {
    it('answers the counts per driver and state', async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await supertest(kernel.server)
        .get('/storage/migration/status')
        .set('Cookie', cookies)

      expect(response.statusCode).toBe(200)
      expect(response.body.data).toMatchObject({
        current_driver: 'local',
        total_files: 0,
        migration_in_progress: false,
        can_cleanup: false,
      })
    })

    it('403 for whoever is not MASTER', async () => {
      const registered = await createAuthenticatedUserInGroup({
        groupSlug: ROLE.REGISTERED,
        groupName: 'Registered',
        permissionSlugs: [],
        email: 'comum@lowcodejs.test',
      })

      const response = await supertest(kernel.server)
        .get('/storage/migration/status')
        .set('Cookie', registered.cookies)

      expect(response.statusCode).toBe(403)
    })

    it('401 without a session', async () => {
      const response = await supertest(kernel.server).get(
        '/storage/migration/status',
      )

      expect(response.statusCode).toBe(401)
    })
  })
})

/**
 * The migration status in the API suite (MIG-01): the documented shape, the
 * total equal to the sum per location, and nothing to clean without a migration; only MASTER reads it.
 */
describe('E2E Storage Migration Status shape', () => {
  beforeEach(async () => {
    await resetSuite(stores.storages)
  })

  it('documented shape, coherent total and nothing to clean; ADMINISTRATOR 403', async () => {
    const { cookies } = await createAuthenticatedUser()
    const admin = await createAuthenticatedUserInGroup({
      groupSlug: ROLE.ADMINISTRATOR,
      groupName: 'Administrador',
      permissionSlugs: [],
      email: 'admin-migracao@lowcodejs.test',
    })

    const response = await supertest(kernel.server)
      .get('/storage/migration/status')
      .set('Cookie', cookies)
    const denied = await supertest(kernel.server)
      .get('/storage/migration/status')
      .set('Cookie', admin.cookies)
    const data = response.body.data

    expect(Object.keys(data).sort()).toEqual([
      'active_job_id',
      'by_location',
      'by_status',
      'can_cleanup',
      'current_driver',
      'last_run_at',
      'migration_in_progress',
      'previous_driver',
      'total_files',
    ])
    expect(data.current_driver).toBe('local')
    expect(Object.keys(data.by_location).sort()).toEqual(['local', 's3'])
    expect(Object.keys(data.by_status).sort()).toEqual([
      'failed',
      'idle',
      'in_progress',
      'pending',
    ])
    expect(data.total_files).toBe(data.by_location.local + data.by_location.s3)
    expect(data.migration_in_progress).toBe(false)
    expect(data.can_cleanup).toBe(false)
    expect(denied.statusCode).toBe(403)
  })
})
