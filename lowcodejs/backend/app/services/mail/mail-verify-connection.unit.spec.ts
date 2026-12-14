import type { Setting } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import SettingService from '#services/setting/setting.service'
import { provide } from '#tests/di-fixtures'

/**
 * `POST /setting/test-connection` answered with the raw nodemailer
 * error, so ECONNREFUSED, a timeout or the first line of whatever answered on
 * EMAIL_PROVIDER_HOST:PORT mapped the internal network.
 */

const verify = vi.hoisted(() => vi.fn())
const createTransport = vi.hoisted(() => vi.fn())
vi.mock('nodemailer', () => ({
  default: {
    createTransport,
    getTestMessageUrl: (): boolean => false,
  },
}))

const { default: NodemailerMailService } =
  await import('#services/mail/mail.service')

const SMTP = {
  EMAIL_PROVIDER_HOST: '10.0.0.5',
  EMAIL_PROVIDER_PORT: 22,
  EMAIL_PROVIDER_USER: 'user',
  EMAIL_PROVIDER_PASSWORD: 'pass',
  EMAIL_PROVIDER_FROM: null,
}

function service(): InstanceType<typeof NodemailerMailService> {
  return configureServiceTest({
    service: NodemailerMailService,
    mocks: [
      provide(SettingService, {
        current: (): Promise<Partial<Setting>> => Promise.resolve(SMTP),
      }),
    ],
  })
}

describe('email > verifyConnection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createTransport.mockImplementation(() => ({ verify, close: vi.fn() }))
  })

  it('does not echo the server greeting or the socket error', async () => {
    verify.mockRejectedValue(
      Object.assign(new Error('Invalid greeting. SSH-2.0-OpenSSH_9.6'), {
        code: 'EPROTOCOL',
      }),
    )

    // Only the coarse code leaves the service: the greeting stays in the log.
    expect(await service().verifyConnection()).toBe('UNREACHABLE')
  })

  it('still tells a credential refusal apart', async () => {
    verify.mockRejectedValue(
      Object.assign(new Error('535 bad credentials'), { code: 'EAUTH' }),
    )

    expect(await service().verifyConnection()).toBe('AUTH_FAILED')
  })
})
