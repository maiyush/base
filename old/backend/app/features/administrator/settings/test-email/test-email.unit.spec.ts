import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { SettingMemoryRepository } from '#repositories/setting/setting.memory.repository'
import { WorkspaceMemoryRepository } from '#repositories/workspace/workspace.memory.repository'
import type { SmtpProbeInput } from '#services/mail/mail.contract'
import { MailContract } from '#services/mail/mail.contract'
import SettingService from '#services/setting/setting.service'
import { provide } from '#tests/di-fixtures'
import { settingServiceFor } from '#tests/setting-fixtures'

import AdministratorSettingTestEmailUseCase from './test-email.use-case'

async function setup(): Promise<{
  readonly probed: SmtpProbeInput[]
  readonly useCase: AdministratorSettingTestEmailUseCase
}> {
  const settings = new SettingMemoryRepository()
  const service = settingServiceFor(settings, new WorkspaceMemoryRepository())
  await service.updateCurrent({
    EMAIL_PROVIDER_HOST: 'smtp.gravado',
    EMAIL_PROVIDER_PORT: 587,
    EMAIL_PROVIDER_USER: 'user',
    EMAIL_PROVIDER_PASSWORD: 'senha-gravada',
  })

  const probed: SmtpProbeInput[] = []
  const useCase = configureServiceTest({
    service: AdministratorSettingTestEmailUseCase,
    mocks: [
      provide(SettingService, service),
      provide(MailContract, {
        probeSmtp: async (input: SmtpProbeInput): Promise<string> => {
          probed.push(input)
          return 'OK'
        },
      }),
    ],
  })
  return { probed, useCase }
}

describe('settings > test-email', () => {
  it('probes the stored host with the stored password', async () => {
    const { probed, useCase } = await setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      EMAIL_PROVIDER_HOST: 'smtp.gravado',
      EMAIL_PROVIDER_PORT: 587,
      EMAIL_PROVIDER_USER: 'user',
    })

    expect(result.isRight()).toBe(true)
    expect(probed).toEqual([
      expect.objectContaining({
        host: 'smtp.gravado',
        password: 'senha-gravada',
      }),
    ])
  })

  it('never sends the stored password to another host', async () => {
    const { probed, useCase } = await setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      EMAIL_PROVIDER_HOST: 'smtp.de-quem-digitou',
      EMAIL_PROVIDER_PORT: 587,
      EMAIL_PROVIDER_USER: 'user',
    })

    expect(result.value).toMatchObject({
      status: 422,
      code: 'SECRET_REQUIRED_ON_ENDPOINT_CHANGE',
    })
    expect(probed).toEqual([])
  })
})
