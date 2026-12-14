import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import DataDriverConfigService from '#services/data-driver-config/data-driver-config.service'
import { DatabaseContract } from '#services/database/database.contract'
import SettingService from '#services/setting/setting.service'
import { provide } from '#tests/di-fixtures'
import { seedInstance, settingServiceFor } from '#tests/setting-fixtures'

import SetupStepSubmitDatabaseUseCase from './submit-database.use-case'

type World = { readonly postgres?: boolean }

function setup(world: World = {}): {
  readonly settings: SettingMemoryRepository
  readonly useCase: SetupStepSubmitDatabaseUseCase
} {
  const settings = new SettingMemoryRepository()
  const useCase = configureServiceTest({
    service: SetupStepSubmitDatabaseUseCase,
    mocks: [
      provide(SettingRepository, settings),
      provide(
        SettingService,
        settingServiceFor(settings, new WorkspaceMemoryRepository()),
      ),
      provide(DatabaseContract, {
        configured: (driver: string): boolean =>
          driver === 'mongo' || Boolean(world.postgres),
        pingDriver: async (): Promise<boolean> => true,
      }),
      provide(DataDriverConfigService, {
        reset: (): void => undefined,
      }),
    ],
  })
  return { settings, useCase }
}

describe('setup > submit-database', () => {
  it('records the choice and moves the wizard to `storage`', async () => {
    const { settings, useCase } = setup({ postgres: true })
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'database' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      DATA_DRIVER: 'postgres',
    })

    expect(result.value).toMatchObject({
      currentStep: 'storage',
      dataDriver: 'postgres',
    })
    expect(await settings.storedDataDriver()).toBe('postgres')
  })

  it('the same choice again passes (the retry after a failure)', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, {
      SETUP_CURRENT_STEP: 'database',
      DATA_DRIVER: 'mongo',
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      DATA_DRIVER: 'mongo',
    })

    expect(result.isRight()).toBe(true)
    expect(await settings.storedDataDriver()).toBe('mongo')
  })

  it('answers 409 to a different choice and keeps the stored one', async () => {
    const { settings, useCase } = setup({ postgres: true })
    await seedInstance(settings, {
      SETUP_CURRENT_STEP: 'database',
      DATA_DRIVER: 'mongo',
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      DATA_DRIVER: 'postgres',
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'DATA_DRIVER_ALREADY_CHOSEN',
    })
    expect(await settings.storedDataDriver()).toBe('mongo')
    expect((await settings.findInstanceState())?.setupStep).toBe('database')
  })

  it('answers 422 for Postgres without its connection, writing nothing', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'database' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      DATA_DRIVER: 'postgres',
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'DATA_DRIVER_UNAVAILABLE',
    })
    expect(await settings.storedDataDriver()).toBeNull()
  })

  it('answers 412 out of its step', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'name' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      DATA_DRIVER: 'mongo',
    })

    expect(result.value).toMatchObject({
      status: 412,
      code: 'SETUP_WRONG_STEP',
    })
  })
})
