import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedInstance, settingServiceFor } from '#tests/setting-fixtures'

import SetupStepSubmitUploadUseCase from './submit-upload.use-case'

function setup(): {
  readonly settings: SettingMemoryRepository
  readonly useCase: SetupStepSubmitUploadUseCase
} {
  const settings = new SettingMemoryRepository()
  return {
    settings,
    useCase: new SetupStepSubmitUploadUseCase(
      settingServiceFor(settings, new WorkspaceMemoryRepository()),
      settings,
      new I18nService(),
    ),
  }
}

const BODY = {
  FILE_UPLOAD_MAX_SIZE: 2048,
  FILE_UPLOAD_ACCEPTED: 'pdf;png',
  FILE_UPLOAD_MAX_FILES_PER_UPLOAD: 3,
}

describe('setup > submit-upload', () => {
  it('writes the upload limits and moves to `paging`', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'upload' })

    const result = await useCase.execute({ ...BODY, locale: 'pt-BR' })

    expect(result.value).toMatchObject({ currentStep: 'paging' })
    expect(await settings.findInstance()).toMatchObject(BODY)
  })

  it('answers 409 once the setup is over', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_COMPLETED: true })

    const result = await useCase.execute({ ...BODY, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'SETUP_ALREADY_COMPLETED',
    })
    expect((await settings.findInstance())?.FILE_UPLOAD_MAX_SIZE).toBe(10485760)
  })
})
