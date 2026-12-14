import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedInstance, settingServiceFor } from '#tests/setting-fixtures'

import SetupStepSubmitPagingUseCase from './submit-paging.use-case'

function setup(): {
  readonly settings: SettingMemoryRepository
  readonly useCase: SetupStepSubmitPagingUseCase
} {
  const settings = new SettingMemoryRepository()
  return {
    settings,
    useCase: new SetupStepSubmitPagingUseCase(
      settingServiceFor(settings, new WorkspaceMemoryRepository()),
      settings,
      new I18nService(),
    ),
  }
}

describe('setup > submit-paging', () => {
  it('writes the page size, only real clone tables, and moves to `email`', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'paging' })
    const table = '64b7f0c2a1b2c3d4e5f60718'

    const result = await useCase.execute({
      locale: 'pt-BR',
      PAGINATION_PER_PAGE: 50,
      MODEL_CLONE_TABLES: [table, 'not-an-id'],
    })

    expect(result.value).toMatchObject({ currentStep: 'email' })
    expect(await settings.findInstance()).toMatchObject({
      PAGINATION_PER_PAGE: 50,
      MODEL_CLONE_TABLES: [table],
    })
  })

  it('answers 412 out of its step', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'upload' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      PAGINATION_PER_PAGE: 50,
    })

    expect(result.value).toMatchObject({
      status: 412,
      code: 'SETUP_WRONG_STEP',
    })
    expect((await settings.findInstance())?.PAGINATION_PER_PAGE).toBe(20)
  })
})
