import supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import { Env } from '#start/env'
import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import {
  instanceSetting,
  putSetupStep,
  seedSetupStep,
} from '#tests/setup-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * The wizard `upload` step: requires being the current step (412 outside it), stores
 * what it received in the installation Setting and advances to `paging` -- the order is that of
 * `SETUP_STEPS`: admin, name, database, storage, logos, upload, paging, email.
 */
describe('E2E Setup upload Controller', () => {
  beforeEach(async () => {
    await resetRateLimit('setup-step')
    await resetSuite(stores.settings)
  })

  afterAll(async () => {
    await stores.settings.collection().deleteMany({})
  })

  describe('PUT /setup/step/upload', () => {
    it('stores the step and advances to paging', async () => {
      const { cookies } = await createAuthenticatedUser()
      await seedSetupStep('upload')

      const response = await putSetupStep('upload', cookies, {
        FILE_UPLOAD_MAX_SIZE: 1048576,
        FILE_UPLOAD_ACCEPTED: 'png;pdf',
        FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 3,
      })

      expect(response.statusCode).toBe(200)
      expect(response.body.currentStep).toBe('paging')
      expect((await instanceSetting()).FILE_UPLOAD_MAX_FILES_PER_UPLOAD).toBe(3)
    })

    it('412 SETUP_WRONG_STEP outside the current step', async () => {
      const { cookies } = await createAuthenticatedUser()
      await seedSetupStep('admin')

      const response = await putSetupStep('upload', cookies, {
        FILE_UPLOAD_MAX_SIZE: 1048576,
        FILE_UPLOAD_ACCEPTED: 'png;pdf',
        FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 3,
      })

      expect(response.statusCode).toBe(412)
      expect(response.body.code).toBe('SETUP_WRONG_STEP')
    })

    it('404 after the installation is completed', async () => {
      const { cookies } = await createAuthenticatedUser()
      await seedSetupStep('upload', { SETUP_COMPLETED: true })

      const response = await putSetupStep('upload', cookies, {
        FILE_UPLOAD_MAX_SIZE: 1048576,
        FILE_UPLOAD_ACCEPTED: 'png;pdf',
        FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 3,
      })

      // Completed, the route does not even say it exists (SetupBootstrapMiddleware).
      expect(response.statusCode).toBe(404)
    })

    it('422 for a body outside the format', async () => {
      const { cookies } = await createAuthenticatedUser()
      await seedSetupStep('upload')

      const response = await putSetupStep('upload', cookies, {
        FILE_UPLOAD_MAX_SIZE: 'muito',
      })

      expect(response.statusCode).toBe(422)
    })

    it('401 without a session', async () => {
      await seedSetupStep('upload')

      const response = await supertest(kernel.server)
        .put('/setup/step/upload')
        .set('X-Setup-Secret', Env.SETUP_BOOTSTRAP_SECRET)
        .send({})

      expect(response.statusCode).toBe(401)
    })
  })
})
