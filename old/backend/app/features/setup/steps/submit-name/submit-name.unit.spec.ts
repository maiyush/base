import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { SettingRepository } from '#repositories/setting/setting.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import { WorkspaceRepository } from '#repositories/workspace/workspace.repository'
import SettingService from '#services/setting/setting.service'
import SlugService from '#services/slug/slug.service'
import WorkspaceService from '#services/workspace/workspace.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { seedInstance, settingServiceFor } from '#tests/setting-fixtures'

import SetupStepSubmitNameUseCase from './submit-name.use-case'

function setup(): {
  readonly settings: SettingMemoryRepository
  readonly useCase: SetupStepSubmitNameUseCase
} {
  const settings = new SettingMemoryRepository()
  const useCase = configureServiceTest({
    service: SetupStepSubmitNameUseCase,
    mocks: [
      provide(SettingRepository, settings),
      provide(
        SettingService,
        settingServiceFor(settings, new WorkspaceMemoryRepository()),
      ),
      provide(SlugService, {
        unique: (name: string): string => name.toLowerCase(),
      }),
      provide(WorkspaceService, {
        ensureDefault: async (input: {
          slug: string
        }): Promise<{ slug: string }> => ({ slug: input.slug }),
      }),
      provide(WorkspaceRepository, new WorkspaceMemoryRepository()),
    ],
  })
  return { settings, useCase }
}

describe('setup > submit-name', () => {
  it('names the installation, creates the default workspace and moves to `database`', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'name' })

    const result = await useCase.execute({
      SYSTEM_NAME: 'Acme',
      LOCALE: 'en-us',
      actor: actorOf('master'),
    })

    expect(result.value).toMatchObject({
      currentStep: 'database',
      defaultWorkspace: 'acme',
    })
    expect(await settings.findInstance()).toMatchObject({
      SYSTEM_NAME: 'Acme',
      LOCALE: 'en-us',
    })
  })

  it('answers 412 out of its step, naming nothing', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'admin' })

    const result = await useCase.execute({
      SYSTEM_NAME: 'Acme',
      LOCALE: 'en-us',
      actor: actorOf('master'),
    })

    expect(result.value).toMatchObject({
      status: 412,
      code: 'SETUP_WRONG_STEP',
    })
    expect((await settings.findInstance())?.SYSTEM_NAME).not.toBe('Acme')
  })
})
