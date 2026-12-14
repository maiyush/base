import { getInstanceByToken } from 'fastify-decorators'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'

import SettingService from '#services/setting/setting.service'
import { createAuthenticatedUser } from '#tests/auth-fixtures'
import { resetSuite } from '#tests/database-fixtures'
import { resetRateLimit } from '#tests/rate-limit-fixtures'
import { putSetupStep } from '#tests/setup-fixtures'
import { stores } from '#tests/stores-fixtures'

/**
 * The last step closes the wizard. The wizard runs without `X-Workspace`, so what
 * it configured stayed in the instance Setting — and whoever enters the installation
 * enters the default environment, whose Setting was born empty (`current()` does not fall back
 * to the instance). On completion, the default environment receives what the instance
 * has and it does not yet.
 */
describe('E2E Setup Email Step (completion)', () => {
  beforeEach(async () => {
    await resetRateLimit('setup-step')
    await resetSuite(stores.settings)
  })

  afterAll(async () => {
    await stores.settings.collection().deleteMany({})
  })

  it('on completion, the default environment inherits the configuration done in the wizard', async () => {
    // `createAuthenticatedUser` creates the suite environment; here it is the default.
    const { cookies, workspace } = await createAuthenticatedUser()
    await stores.workspaces
      .collection()
      .updateOne({ _id: workspace._id }, { $set: { isDefault: true } })
    await stores.settings.collection().deleteMany({})
    await stores.settings.collection().insertOne({
      workspace: null,
      SETUP_COMPLETED: false,
      SETUP_CURRENT_STEP: 'email',
      SYSTEM_NAME: 'Instalação da Casa',
      LOGO_SMALL_URL: 'http://localhost:3000/storage/pequeno.webp',
      PAGINATION_PER_PAGE: 25,
    })

    const response = await putSetupStep('email', cookies, {
      EMAIL_PROVIDER_HOST: 'smtp.example.com',
      EMAIL_PROVIDER_PORT: 587,
      EMAIL_PROVIDER_USER: 'quem',
      EMAIL_PROVIDER_PASSWORD: 'segredo',
      EMAIL_PROVIDER_FROM: 'quem@example.com',
    })
    expect(response.statusCode).toBe(200)
    expect(response.body.completed).toBe(true)

    const seeded = await stores.settings
      .collection()
      .findOne({ workspace: workspace._id }, { includeHidden: true })
    expect(seeded?.SYSTEM_NAME).toBe('Instalação da Casa')
    expect(seeded?.LOGO_SMALL_URL).toBe(
      'http://localhost:3000/storage/pequeno.webp',
    )
    expect(seeded?.PAGINATION_PER_PAGE).toBe(25)
    expect(seeded?.EMAIL_PROVIDER_HOST).toBe('smtp.example.com')

    // The SMTP password is stored encrypted, and the copy to the default environment is of the
    // stored value — ciphertext and all. It stays readable on the other side
    // because the AAD of a Setting secret is only the key name, without the
    // environment; with the environment inside, this copy would arrive unreadable.
    expect(seeded?.EMAIL_PROVIDER_PASSWORD).toMatch(/^enc:v2:/)
    expect(JSON.stringify(seeded)).not.toContain('segredo')

    const setting = getInstanceByToken<SettingService>(SettingService)
    const ofWorkspace = await setting.forWorkspace(String(workspace._id))
    expect(ofWorkspace.EMAIL_PROVIDER_PASSWORD).toBe('segredo')
    // Wizard and instance state; it does not travel (`false` is the model default).
    expect(seeded?.SETUP_COMPLETED).not.toBe(true)
  })
})
