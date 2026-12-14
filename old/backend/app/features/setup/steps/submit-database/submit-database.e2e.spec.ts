import { DATA_DRIVER } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import type supertest from 'supertest'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import DataDriverConfigService from '#services/data-driver-config/data-driver-config.service'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { putSetupStep, seedSetupStep } from '#tests/setup-fixtures'
import { stores } from '#tests/stores-fixtures'

const POSTGRES = Boolean(process.env.DATA_POSTGRES_URL)

/**
 * The step that chooses the data tables database. The choice is immutable, and
 * that is why the order matters: the database is pinged **before** storing — with it
 * down the already stored choice made every resend fall into 409, and the
 * wizard was left with no way out. Resending the same choice is idempotent.
 */
describe('E2E Setup Database Step', () => {
  beforeEach(async () => {
    await resetRateLimit('setup-step')
    await resetSuite()
    await seedSetupStep('database', { DATA_DRIVER: null })
    getInstanceByToken<DataDriverConfigService>(DataDriverConfigService).reset()
  })

  afterAll(async () => {
    await stores.settings.collection().deleteMany({ workspace: null })
  })

  async function submit(
    cookies: string[],
    driver: string,
  ): Promise<supertest.Response> {
    return putSetupStep('database', cookies, { DATA_DRIVER: driver })
  }

  it('writes the choice, accepts the same resubmission and refuses the swap', async () => {
    const { cookies } = await createAuthenticatedUser()

    const chosen = await submit(cookies, DATA_DRIVER.MONGO)
    expect(chosen.statusCode).toBe(200)
    expect(chosen.body.dataDriver).toBe(DATA_DRIVER.MONGO)
    expect(chosen.body.currentStep).toBe('storage')

    // The step advanced; moving it back simulates the failure after the write (network, the
    // following step) that forced the resend.
    await stores.settings
      .collection()
      .updateOne(
        { workspace: null },
        { $set: { SETUP_CURRENT_STEP: 'database' } },
      )
    const again = await submit(cookies, DATA_DRIVER.MONGO)
    expect(again.statusCode).toBe(200)

    await stores.settings
      .collection()
      .updateOne(
        { workspace: null },
        { $set: { SETUP_CURRENT_STEP: 'database' } },
      )
    const switched = await submit(cookies, DATA_DRIVER.POSTGRES)
    expect([409, 422]).toContain(switched.statusCode)
    if (POSTGRES) expect(switched.body.code).toBe('DATA_DRIVER_ALREADY_CHOSEN')

    const stored = await stores.settings
      .collection()
      .findOne({ workspace: null })
    expect(stored?.DATA_DRIVER).toBe(DATA_DRIVER.MONGO)
  })

  it.skipIf(POSTGRES)(
    'without DATA_POSTGRES_URL Postgres cannot be chosen, and nothing is stored',
    async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await submit(cookies, DATA_DRIVER.POSTGRES)
      expect(response.statusCode).toBe(422)
      expect(response.body.code).toBe('DATA_DRIVER_UNAVAILABLE')

      const stored = await stores.settings
        .collection()
        .findOne({ workspace: null })
      expect(stored?.DATA_DRIVER).toBeNull()
    },
  )

  it.skipIf(!POSTGRES)(
    'with the pool open Postgres is chosen after answering the ping',
    async () => {
      const { cookies } = await createAuthenticatedUser()

      const response = await submit(cookies, DATA_DRIVER.POSTGRES)
      expect(response.statusCode).toBe(200)
      expect(response.body.dataDriver).toBe(DATA_DRIVER.POSTGRES)

      const stored = await stores.settings
        .collection()
        .findOne({ workspace: null })
      expect(stored?.DATA_DRIVER).toBe(DATA_DRIVER.POSTGRES)
    },
  )
})
