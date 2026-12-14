import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import AdministratorSettingTestConnectionUseCase from '#features/administrator/settings/test-connection/test-connection.use-case'
import IdentifierService from '#services/identifier/identifier.service'
import {
  MailContract,
  type SmtpVerifyResult,
} from '#services/mail/mail.contract'
import { StorageContract } from '#services/storage/storage.contract'
import { provide } from '#tests/di-fixtures'

/**
 * The Settings "Testar conexao": a wrong S3 or SMTP only showed up on the
 * first upload or e-mail that failed.
 */
function useCase(input: {
  write?: () => Promise<unknown>
  verify?: () => Promise<SmtpVerifyResult>
}): AdministratorSettingTestConnectionUseCase {
  return configureServiceTest({
    service: AdministratorSettingTestConnectionUseCase,
    mocks: [
      provide(StorageContract, {
        ensureReady: async (): Promise<void> => undefined,
        writeRaw: input.write ?? (async (): Promise<object> => ({})),
        delete: async (): Promise<boolean> => true,
      }),
      provide(MailContract, {
        verifyConnection:
          input.verify ?? (async (): Promise<SmtpVerifyResult> => 'OK'),
      }),
      provide(IdentifierService, { generate: (): string => 'abc' }),
    ],
  })
}

describe('setting > testar conexao', () => {
  it('storage that writes and deletes answers success', async () => {
    const result = await useCase({}).execute({
      locale: 'pt-BR',
      target: 'storage',
    })
    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({ success: true })
  })

  it('a storage failure becomes a message, not a 500', async () => {
    const result = await useCase({
      write: async () => {
        throw new Error('AccessDenied')
      },
    }).execute({ locale: 'pt-BR', target: 'storage' })
    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({
      success: false,
      message: 'Falha no armazenamento: AccessDenied',
    })
  })

  it('e-mail returns the SMTP result in the language of the requester', async () => {
    const result = await useCase({
      verify: async () => 'AUTH_FAILED',
    }).execute({ locale: 'en', target: 'email' })
    expect(result.value).toEqual({
      success: false,
      message: 'SMTP connection failed: user or password refused',
    })
  })
})
