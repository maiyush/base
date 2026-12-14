import { SetupStepSubmitLogosValidator } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedInstance, settingServiceFor } from '#tests/setting-fixtures'

import SetupStepSubmitLogosUseCase from './submit-logos.use-case'

function setup(): {
  readonly settings: SettingMemoryRepository
  readonly useCase: SetupStepSubmitLogosUseCase
} {
  const settings = new SettingMemoryRepository()
  return {
    settings,
    useCase: new SetupStepSubmitLogosUseCase(
      settingServiceFor(settings, new WorkspaceMemoryRepository()),
      settings,
      new I18nService(),
    ),
  }
}

const BODY = { LOGO_SMALL_URL: '/logo-p.png', LOGO_LARGE_URL: null }

describe('setup > submit-logos', () => {
  it('writes the logos and moves the wizard to `upload`', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'logos' })

    const result = await useCase.execute({ ...BODY, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      completed: false,
      currentStep: 'upload',
    })
    expect(await settings.findInstance()).toMatchObject({
      LOGO_SMALL_URL: '/logo-p.png',
      LOGO_LARGE_URL: null,
      SETUP_CURRENT_STEP: 'upload',
    })
  })

  it('answers 412 out of its step, writing nothing', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'storage' })

    const result = await useCase.execute({ ...BODY, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 412,
      code: 'SETUP_WRONG_STEP',
    })
    expect((await settings.findInstance())?.LOGO_SMALL_URL).toBeNull()
  })
})

/** The wizard logos step writes the same fields as `PUT /setting`. */
describe('setup > logos validator', () => {
  it('refuses a scheme that executes', async () => {
    expect(() =>
      SetupStepSubmitLogosValidator.parse({
        LOGO_SMALL_URL: 'javascript:alert(1)',
        LOGO_LARGE_URL: null,
      }),
    ).toThrow()
  })

  it('accepts a storage path, an https URL and null', async () => {
    const parsed = SetupStepSubmitLogosValidator.parse({
      LOGO_SMALL_URL: '/storage/logo.png',
      LOGO_LARGE_URL: 'https://cdn.exemplo.com/logo.png',
    })
    expect(parsed.LOGO_SMALL_URL).toBe('/storage/logo.png')
    expect(parsed.LOGO_LARGE_URL).toBe('https://cdn.exemplo.com/logo.png')
  })
})
