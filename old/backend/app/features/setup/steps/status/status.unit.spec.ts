import { SETUP_STEPS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { DatabaseContract } from '#services/database/database.contract'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { provide } from '#tests/di-fixtures'
import { seedInstance } from '#tests/setting-fixtures'

import SetupStepStatusUseCase from './status.use-case'

function setup(): {
  readonly settings: SettingMemoryRepository
  readonly useCase: SetupStepStatusUseCase
} {
  const settings = new SettingMemoryRepository()
  const useCase = configureServiceTest({
    service: SetupStepStatusUseCase,
    mocks: [
      provide(SettingRepository, settings),
      provide(UserGroupAuthorityService, {
        hasInstallationMaster: async (): Promise<boolean> => true,
      }),
      provide(DatabaseContract, { configured: (): boolean => false }),
    ],
  })
  return { settings, useCase }
}

describe('setup > status', () => {
  it('without the secret answers only whether the setup is over', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'storage' })

    const result = await useCase.execute({ locale: 'pt-BR', authorized: false })

    expect(result.value).toEqual({
      completed: false,
      currentStep: null,
      hasAdmin: false,
      steps: SETUP_STEPS,
      availableDataDrivers: [],
      dataDriver: null,
    })
  })

  it('a fresh installation starts at `admin`', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({ locale: 'pt-BR', authorized: true })

    expect(result.value).toMatchObject({
      completed: false,
      currentStep: 'admin',
      availableDataDrivers: ['mongo'],
      dataDriver: null,
    })
  })

  it('reports the stored step and the chosen database', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, {
      SETUP_CURRENT_STEP: 'logos',
      DATA_DRIVER: 'mongo',
    })

    const result = await useCase.execute({ locale: 'pt-BR', authorized: true })

    expect(result.value).toMatchObject({
      completed: false,
      currentStep: 'logos',
      hasAdmin: true,
      dataDriver: 'mongo',
    })
  })
})
