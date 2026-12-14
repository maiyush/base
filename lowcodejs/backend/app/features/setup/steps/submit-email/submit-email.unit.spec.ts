import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import {
  DEFAULT_WORKSPACE_ID,
  defaultWorkspaceRow,
  seedInstance,
  settingServiceFor,
} from '#tests/setting-fixtures'

import SetupStepSubmitEmailUseCase from './submit-email.use-case'

function setup(): {
  readonly settings: SettingMemoryRepository
  readonly useCase: SetupStepSubmitEmailUseCase
} {
  const settings = new SettingMemoryRepository()
  const service = settingServiceFor(
    settings,
    new WorkspaceMemoryRepository([defaultWorkspaceRow()]),
  )
  return {
    settings,
    useCase: new SetupStepSubmitEmailUseCase(
      service,
      settings,
      new I18nService(),
    ),
  }
}

const SMTP = {
  EMAIL_PROVIDER_HOST: 'smtp.exemplo.com',
  EMAIL_PROVIDER_PORT: 587,
  EMAIL_PROVIDER_USER: 'user',
  EMAIL_PROVIDER_PASSWORD: 'senha-do-smtp',
  EMAIL_PROVIDER_FROM: 'no-reply@exemplo.com',
}

describe('setup > submit-email', () => {
  it('ends the wizard and the default workspace inherits the setup', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, {
      SETUP_CURRENT_STEP: 'email',
      SYSTEM_NAME: 'Acme',
      DATA_DRIVER: 'mongo',
    })

    const result = await useCase.execute({ ...SMTP, locale: 'pt-BR' })

    expect(result.value).toMatchObject({ completed: true, currentStep: null })
    const workspace = await settings.findForWorkspace(DEFAULT_WORKSPACE_ID)
    expect(workspace).toMatchObject({
      SYSTEM_NAME: 'Acme',
      EMAIL_PROVIDER_HOST: 'smtp.exemplo.com',
      // Installation state never reaches a workspace.
      DATA_DRIVER: null,
    })
  })

  it('keeps the SMTP password sealed at rest, on both documents', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_CURRENT_STEP: 'email' })

    await useCase.execute({ ...SMTP, locale: 'pt-BR' })

    const instance = await settings.findInstance()
    const workspace = await settings.findForWorkspace(DEFAULT_WORKSPACE_ID)
    expect(instance?.EMAIL_PROVIDER_PASSWORD).toMatch(/^enc:v2:/)
    expect(workspace?.EMAIL_PROVIDER_PASSWORD).toBe(
      instance?.EMAIL_PROVIDER_PASSWORD,
    )
  })

  it('answers 409 once the setup is over, writing nothing', async () => {
    const { settings, useCase } = setup()
    await seedInstance(settings, { SETUP_COMPLETED: true })

    const result = await useCase.execute({ ...SMTP, locale: 'pt-BR' })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'SETUP_ALREADY_COMPLETED',
    })
    expect((await settings.findInstance())?.EMAIL_PROVIDER_HOST).toBeNull()
  })
})
