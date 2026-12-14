import supertest from 'supertest'
import type * as Undici from 'undici'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { kernel } from '#start/kernel'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { setExtensionEnabled } from '#tests/extension-seed-fixtures'
import {
  CENTRAL,
  REPOSITORY,
  resetRepository,
  stubNetwork,
} from '#tests/repository-api-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * The fake network: `safeFetch` uses undici's `fetch`, so that is what gets swapped.
 * Every case here must be refused before reaching it.
 */
const fetchMock = vi.hoisted(() => vi.fn())
vi.mock('undici', async (importOriginal) => ({
  ...(await importOriginal<typeof Undici>()),
  fetch: fetchMock,
}))

/**
 * What crosses the module's actions: the repository settings and the module switch
 * answer the same on the consumer routes (`/apps`, `/install`) and the publisher one
 * (`/catalog`), before any network call. Each action's own cases live next to it.
 */
describe('E2E Repository Module', () => {
  beforeEach(async () => {
    await resetRepository()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    fetchMock.mockReset()
  })

  it('central on loopback: 503 REPOSITORY_NOT_CONFIGURED; disabled: REPOSITORY_DISABLED on install', async () => {
    const { cookies } = await createAuthenticatedUser()
    stubNetwork(fetchMock, `${CENTRAL}/pacote.json`)
    await stores.settings
      .collection()
      .updateMany({}, { $set: { REPOSITORY_URL: 'http://127.0.0.1:3000' } })
    const install = (): supertest.Test =>
      supertest(kernel.server)
        .post(`${REPOSITORY}/install`)
        .set('Cookie', cookies)
        .send({ appId: 'app-1' })

    const apps = await supertest(kernel.server)
      .get(`${REPOSITORY}/apps`)
      .set('Cookie', cookies)
    const loopback = await install()
    await stores.settings
      .collection()
      .updateMany({}, { $set: { REPOSITORY_ENABLED: false } })
    const disabled = await install()

    expect(`${apps.statusCode} ${apps.body.code}`).toBe(
      '503 REPOSITORY_NOT_CONFIGURED',
    )
    expect(`${loopback.statusCode} ${loopback.body.code}`).toBe(
      '503 REPOSITORY_NOT_CONFIGURED',
    )
    expect(`${disabled.statusCode} ${disabled.body.code}`).toBe(
      '503 REPOSITORY_DISABLED',
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('module disabled: 404 EXTENSION_NOT_ACTIVE on catalog, apps and install', async () => {
    const { cookies } = await createAuthenticatedUser()
    await setExtensionEnabled({ extensionId: 'repository', enabled: false })

    try {
      const catalog = await supertest(kernel.server).get(
        `${REPOSITORY}/catalog`,
      )
      const apps = await supertest(kernel.server)
        .get(`${REPOSITORY}/apps`)
        .set('Cookie', cookies)
      const install = await supertest(kernel.server)
        .post(`${REPOSITORY}/install`)
        .set('Cookie', cookies)
        .send({ appId: 'x' })

      for (const response of [catalog, apps, install]) {
        expect(`${response.statusCode} ${response.body.code}`).toBe(
          '404 EXTENSION_NOT_ACTIVE',
        )
      }
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      await setExtensionEnabled({ extensionId: 'repository', enabled: true })
    }
  })
})
