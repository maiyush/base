import type { Setting } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import SettingService from '#services/setting/setting.service'
import { TemplateContract } from '#services/template/template.contract'
import type { TemplateEntry } from '#services/template/template.contract'
import { TemplateFake } from '#services/template/template.fake'
import { provide } from '#tests/di-fixtures'
import { TEMPLATE_ENTRY } from '#tests/template-fixtures'

import PublicSettingShowUseCase from './show.use-case'

const DEFAULT_ENTRY: TemplateEntry = {
  ...TEMPLATE_ENTRY,
  manifest: { ...TEMPLATE_ENTRY.manifest, id: 'default', version: '2.0.0' },
}

function useCase(
  current: Partial<Setting> | null,
  instance: Partial<Setting> | null = current,
): PublicSettingShowUseCase {
  return configureServiceTest({
    service: PublicSettingShowUseCase,
    mocks: [
      provide(SettingService, {
        current: async (): Promise<Partial<Setting> | null> => current,
        instance: async (): Promise<Partial<Setting> | null> => instance,
      }),
      provide(
        TemplateContract,
        new TemplateFake([TEMPLATE_ENTRY, DEFAULT_ENTRY]),
      ),
    ],
  })
}

/**
 * `GET /setting/public` answers without a session. The current wizard step told
 * whoever looked from outside that the bootstrap window is open and how far it
 * got; `GET /setup/status` already hid it from whoever does not bring the secret.
 */
describe('settings > public', () => {
  it('does not publish the current step of a setup in progress', async () => {
    const result = await useCase({
      SETUP_COMPLETED: false,
      SETUP_CURRENT_STEP: 'storage',
    }).execute({ locale: 'pt-BR' })

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({
      SETUP_COMPLETED: false,
      SETUP_CURRENT_STEP: null,
    })
  })

  it('without a document, it does not announce the first step either', async () => {
    const result = await useCase(null).execute({ locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      SETUP_COMPLETED: false,
      SETUP_CURRENT_STEP: null,
    })
  })

  it('publishes the theme of the installation, even when a workspace answers', async () => {
    const result = await useCase(
      { SETUP_COMPLETED: true },
      { TEMPLATE: 'acme', TEMPLATE_PRIMARY_COLOR: '#112233' },
    ).execute({ locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      TEMPLATE: 'acme',
      TEMPLATE_VERSION: '1.0.0',
      TEMPLATE_PRIMARY_COLOR: '#112233',
    })
  })

  it('falls back to the default, without its adjustment, when the stored template left the disk', async () => {
    const result = await useCase(
      { SETUP_COMPLETED: true },
      { TEMPLATE: 'gone', TEMPLATE_PRIMARY_COLOR: '#112233' },
    ).execute({ locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      TEMPLATE: 'default',
      TEMPLATE_VERSION: '2.0.0',
      TEMPLATE_PRIMARY_COLOR: null,
    })
  })
})
