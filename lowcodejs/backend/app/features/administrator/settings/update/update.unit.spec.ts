import { AdministratorSettingUpdateValidator } from '@lowcodejs/shared'
import type { User } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'
import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import LlmConfigService from '#services/llm-config/llm-config.service'
import SettingService from '#services/setting/setting.service'
import { StorageContract } from '#services/storage/storage.contract'
import { TemplateContract } from '#services/template/template.contract'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedInstance, settingServiceFor } from '#tests/setting-fixtures'
import { templatesWithAcme } from '#tests/template-fixtures'

import AdministratorSettingUpdateUseCase from './update.use-case'

type World = {
  readonly master?: boolean
  readonly storageReady?: boolean
}

function setup(world: World = {}): {
  readonly settings: SettingMemoryRepository
  readonly service: SettingService
  readonly useCase: AdministratorSettingUpdateUseCase
} {
  const settings = new SettingMemoryRepository()
  const service = settingServiceFor(settings, new WorkspaceMemoryRepository())
  const useCase = configureServiceTest({
    service: AdministratorSettingUpdateUseCase,
    mocks: [
      provide(SettingService, service),
      provide(
        LlmConfigService,
        getInstanceByToken<LlmConfigService>(LlmConfigService),
      ),
      provide(StorageContract, {
        ensureReady: async (): Promise<void> => {
          if (world.storageReady === false) throw new Error('bucket fora')
        },
      }),
      provide(TemplateContract, templatesWithAcme()),
      provide(UserRepository, {
        findActiveView: async (): Promise<User> =>
          UserFactory.makeUser({ _id: 'actor' }),
      }),
      provide(UserGroupAuthorityService, {
        isMaster: async (): Promise<boolean> => world.master ?? true,
      }),
    ],
  })
  return { settings, service, useCase }
}

describe('settings > update', () => {
  it('writes the edit and never the immutable installation keys', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { DATA_DRIVER: 'mongo' })

    const result = await useCase.execute({
      SYSTEM_NAME: 'Novo nome',
      DATA_DRIVER: 'postgres',
      SETUP_COMPLETED: true,
      actor: actorOf('actor'),
    })

    expect(result.value).toMatchObject({ SYSTEM_NAME: 'Novo nome' })
    expect(await settings.findInstance()).toMatchObject({
      SYSTEM_NAME: 'Novo nome',
      DATA_DRIVER: 'mongo',
      SETUP_COMPLETED: false,
    })
  })

  it('answers 422 to an s3 driver without what it needs, writing nothing', async () => {
    const { settings, useCase } = setup()

    const result = await useCase.execute({
      STORAGE_DRIVER: 's3',
      actor: actorOf('actor'),
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'VALIDATION_ERROR',
    })
    expect((await settings.findInstance())?.STORAGE_DRIVER ?? 'local').toBe(
      'local',
    )
  })

  it('answers 403 to a storage change by whoever is not MASTER', async () => {
    const { useCase } = setup({ master: false })

    const result = await useCase.execute({
      STORAGE_BUCKET: 'outro',
      actor: actorOf('actor'),
    })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'STORAGE_SETTINGS_MASTER_ONLY',
    })
  })

  it('answers 403 to publishing the app catalogue by whoever is not MASTER (F7-08)', async () => {
    const { useCase } = setup({ master: false })

    const result = await useCase.execute({
      REPOSITORY_CATALOG_PUBLISHED: true,
      actor: actorOf('actor'),
    })

    expect(result.value).toMatchObject({
      status: 403,
      code: 'REPOSITORY_CATALOG_MASTER_ONLY',
    })
  })

  it('lets MASTER publish the app catalogue', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      REPOSITORY_CATALOG_PUBLISHED: true,
      actor: actorOf('actor'),
    })

    expect(result.value).toMatchObject({ REPOSITORY_CATALOG_PUBLISHED: true })
  })

  /**
   * The answer was the stored document minus a denylist of six credentials:
   * any key the document carries (`_id`, `workspace`, timestamps, a marker, a
   * credential added later) went back. It now answers the same allowlist the
   * `GET` gives whoever manages the settings.
   */
  it('answers only the allowlisted fields, never the raw document', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      SYSTEM_NAME: 'Novo nome',
      actor: actorOf('actor'),
    })

    expect(result.isRight()).toBe(true)
    const keys = Object.keys(result.value)
    expect(keys).toContain('SYSTEM_NAME')
    expect(keys).toContain('STORAGE_ENDPOINT')
    expect(keys).toContain('SECRETS_CONFIGURED')
    for (const raw of ['_id', 'workspace', 'createdAt', 'updatedAt']) {
      expect(keys).not.toContain(raw)
    }
  })

  it('a blank secret keeps the stored one, which never goes back', async () => {
    const { service, useCase } = setup()
    await service.updateCurrent({
      EMAIL_PROVIDER_HOST: 'smtp.exemplo.com',
      EMAIL_PROVIDER_PORT: 587,
      EMAIL_PROVIDER_USER: 'user',
      EMAIL_PROVIDER_PASSWORD: 'senha-do-smtp',
    })

    const result = await useCase.execute({
      EMAIL_PROVIDER_PASSWORD: '',
      actor: actorOf('actor'),
    })

    expect(result.value).toMatchObject({
      SECRETS_CONFIGURED: { EMAIL_PROVIDER_PASSWORD: true },
    })
    expect(JSON.stringify(result.value)).not.toContain('senha-do-smtp')
    expect((await service.current()).EMAIL_PROVIDER_PASSWORD).toBe(
      'senha-do-smtp',
    )
  })

  it('answers 422 to a new SMTP host without the password again', async () => {
    const { service, useCase } = setup()
    await service.updateCurrent({
      EMAIL_PROVIDER_HOST: 'smtp.antigo',
      EMAIL_PROVIDER_PORT: 587,
      EMAIL_PROVIDER_USER: 'user',
      EMAIL_PROVIDER_PASSWORD: 'senha-do-smtp',
    })

    const result = await useCase.execute({
      EMAIL_PROVIDER_HOST: 'smtp.de-quem-trocou',
      actor: actorOf('actor'),
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
    })
    expect((await service.current()).EMAIL_PROVIDER_HOST).toBe('smtp.antigo')
  })

  it('puts the storage back when the new one does not come up', async () => {
    const { service, useCase } = setup({ storageReady: false })

    const result = await useCase.execute({
      STORAGE_DRIVER: 's3',
      STORAGE_ENDPOINT: 'https://s3.exemplo.com',
      STORAGE_BUCKET: 'arquivos',
      STORAGE_ACCESS_KEY: 'chave',
      STORAGE_SECRET_KEY: 'segredo',
      actor: actorOf('actor'),
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'STORAGE_NOT_READY',
    })
    expect(await service.current()).toMatchObject({
      STORAGE_DRIVER: 'local',
      STORAGE_ENDPOINT: null,
      STORAGE_BUCKET: null,
    })
  })
})

/**
 * The five visual identity URLs become the `src` of an `<img>` and the background of the
 * login screen. They were free text (`optionalText`), while the sibling URLs of the
 * same body already went through `.url()`: `javascript:` and `data:` were stored.
 */
const BRANDING = [
  'LOGO_SMALL_URL',
  'LOGO_LARGE_URL',
  'LOGO_SMALL_DARK_URL',
  'LOGO_LARGE_DARK_URL',
  'LOGIN_BACKGROUND_URL',
] as const

describe('settings > update validator > identidade visual', () => {
  for (const key of BRANDING) {
    it(`${key} rejects a scheme that executes`, async () => {
      expect(() =>
        AdministratorSettingUpdateValidator.parse({
          [key]: 'javascript:alert(1)',
        }),
      ).toThrow()
      expect(() =>
        AdministratorSettingUpdateValidator.parse({
          [key]: 'data:image/svg+xml,<svg onload=alert(1)>',
        }),
      ).toThrow()
    })

    it(`${key} accepts an http(s) URL, a storage path and null`, async () => {
      for (const value of [
        'https://cdn.exemplo.com/logo.png',
        'http://localhost:3000/storage/logo.webp',
        '/storage/logo-small.webp',
        null,
      ]) {
        const parsed = AdministratorSettingUpdateValidator.parse({
          [key]: value,
        })
        expect(parsed[key]).toBe(value)
      }
    })
  }

  describe('theme', () => {
    it('lets the MASTER switch the template and adjust the primary color', async () => {
      const { settings, useCase } = setup()
      await seedInstance(settings, {})

      const result = await useCase.execute({
        TEMPLATE: 'acme',
        TEMPLATE_PRIMARY_COLOR: '#112233',
        actor: actorOf('actor'),
      })

      expect(result.isRight()).toBe(true)
      expect(await settings.findInstance()).toMatchObject({
        TEMPLATE: 'acme',
        TEMPLATE_PRIMARY_COLOR: '#112233',
      })
    })

    it('lets a non-MASTER save another card with the stored theme untouched', async () => {
      const { settings, useCase } = setup({ master: false })
      await seedInstance(settings, { TEMPLATE: 'default' })

      const result = await useCase.execute({
        SYSTEM_NAME: 'Outro nome',
        TEMPLATE: 'default',
        TEMPLATE_PRIMARY_COLOR: null,
        actor: actorOf('actor'),
      })

      expect(result.isRight()).toBe(true)
    })

    it('answers 403 to whoever is not MASTER', async () => {
      const { settings, useCase } = setup({ master: false })
      await seedInstance(settings, {})

      const result = await useCase.execute({
        TEMPLATE: 'acme',
        actor: actorOf('actor'),
      })

      expect(result.value).toMatchObject({
        status: 403,
        code: 'TEMPLATE_SETTINGS_MASTER_ONLY',
      })
    })

    it('answers 422 to a template that is not on disk', async () => {
      const { settings, useCase } = setup()
      await seedInstance(settings, {})

      const result = await useCase.execute({
        TEMPLATE: 'gone',
        actor: actorOf('actor'),
      })

      expect(result.value).toMatchObject({
        status: 422,
        code: 'TEMPLATE_UNKNOWN',
      })
    })

    it('answers 422 to an adjustment the template does not allow', async () => {
      const { settings, useCase } = setup()
      await seedInstance(settings, {})

      const result = await useCase.execute({
        TEMPLATE: 'acme',
        TEMPLATE_RADIUS: '0.5rem',
        actor: actorOf('actor'),
      })

      expect(result.value).toMatchObject({
        status: 422,
        code: 'TEMPLATE_ADJUSTMENT_NOT_ALLOWED',
      })
    })

    it('clears the adjustments of the previous template on a switch', async () => {
      const { settings, useCase } = setup()
      await seedInstance(settings, {
        TEMPLATE: 'default',
        TEMPLATE_PRIMARY_COLOR: '#aabbcc',
      })

      await useCase.execute({ TEMPLATE: 'acme', actor: actorOf('actor') })

      expect(await settings.findInstance()).toMatchObject({
        TEMPLATE: 'acme',
        TEMPLATE_PRIMARY_COLOR: null,
      })
    })
  })
})
