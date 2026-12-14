import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import SettingService from '#services/setting/setting.service'
import { StorageContract } from '#services/storage/storage.contract'
import { provide } from '#tests/di-fixtures'
import { seedInstance, settingServiceFor } from '#tests/setting-fixtures'

import SetupStepSubmitStorageUseCase from './submit-storage.use-case'

function setup(): {
  readonly settings: SettingMemoryRepository
  readonly useCase: SetupStepSubmitStorageUseCase
} {
  const settings = new SettingMemoryRepository()
  const useCase = configureServiceTest({
    service: SetupStepSubmitStorageUseCase,
    mocks: [
      provide(SettingRepository, settings),
      provide(
        SettingService,
        settingServiceFor(settings, new WorkspaceMemoryRepository()),
      ),
      provide(StorageContract, {
        ensureReady: async (): Promise<void> => undefined,
      }),
    ],
  })
  return { settings, useCase }
}

const S3 = {
  STORAGE_DRIVER: 's3' as const,
  STORAGE_ENDPOINT: 'https://s3.exemplo.com',
  STORAGE_BUCKET: 'arquivos',
  STORAGE_ACCESS_KEY: 'chave-do-s3',
  STORAGE_SECRET_KEY: 'segredo-do-s3',
}

describe('setup > submit-storage', () => {
  it('writes the storage, the region default and moves to `logos`', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'storage' })

    const result = await useCase.execute({ ...S3, locale: 'pt-BR' })

    expect(result.value).toMatchObject({ currentStep: 'logos' })
    expect(await settings.findInstance()).toMatchObject({
      STORAGE_DRIVER: 's3',
      STORAGE_REGION: 'us-east-1',
      STORAGE_BUCKET: 'arquivos',
    })
  })

  it('stores the credentials sealed, never in clear', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'storage' })

    await useCase.execute({ ...S3, locale: 'pt-BR' })

    const stored = await settings.findInstance()
    expect(stored?.STORAGE_ACCESS_KEY).toMatch(/^enc:v2:/)
    expect(stored?.STORAGE_SECRET_KEY).toMatch(/^enc:v2:/)
    expect(JSON.stringify(stored)).not.toContain('segredo-do-s3')
  })

  it('answers 412 out of its step', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'database' })

    const result = await useCase.execute({ ...S3, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 412,
      code: 'SETUP_WRONG_STEP',
    })
    expect((await settings.findInstance())?.STORAGE_DRIVER).toBe('local')
  })
})
