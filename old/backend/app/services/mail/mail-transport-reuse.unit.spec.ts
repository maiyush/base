import type { Setting } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import SettingService from '#services/setting/setting.service'
import { provide } from '#tests/di-fixtures'

/**
 * The service created a new transport for each e-mail -- connection and TLS handshake
 * per send, one per recipient in a batch dispatch. And "SMTP nao
 * configurado" came back as a common failure, which the queue repeated three times with
 * backoff without anything being able to change.
 */

const sendMail = vi.hoisted(() => vi.fn())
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
  EMAIL_PROVIDER_HOST: 'smtp.example',
  EMAIL_PROVIDER_PORT: 587,
  EMAIL_PROVIDER_USER: 'user',
  EMAIL_PROVIDER_PASSWORD: 'pass',
  EMAIL_PROVIDER_FROM: null,
}

function service(
  setting: Partial<Setting> | null,
): InstanceType<typeof NodemailerMailService> {
  return configureServiceTest({
    service: NodemailerMailService,
    mocks: [
      provide(SettingService, {
        current: (): Promise<Partial<Setting> | null> =>
          Promise.resolve(setting),
      }),
    ],
  })
}

const MESSAGE = { to: ['a@example.com'], subject: 'Oi', body: '<p>oi</p>' }

describe('email > transport and non-recoverable error', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createTransport.mockImplementation(() => ({ sendMail, close: vi.fn() }))
    sendMail.mockResolvedValue({})
  })

  it('reuses the transport between sends with the same configuration', async () => {
    const email = service(SMTP)

    await email.sendEmail(MESSAGE)
    await email.sendEmail(MESSAGE)
    await email.sendEmail(MESSAGE)

    expect(createTransport).toHaveBeenCalledTimes(1)
    expect(sendMail).toHaveBeenCalledTimes(3)
  })

  it('unconfigured SMTP comes back as non-recoverable', async () => {
    const result = await service({
      ...SMTP,
      EMAIL_PROVIDER_HOST: null,
    }).sendEmail(MESSAGE)

    expect(result).toMatchObject({ success: false, retryable: false })
    expect(createTransport).not.toHaveBeenCalled()
  })
})

/**
 * A table script builds the body at runtime with any length, and the plain
 * text part is computed on the host, outside the sandbox time limit.
 */
describe('email > plain text part', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    createTransport.mockImplementation(() => ({ sendMail, close: vi.fn() }))
    sendMail.mockResolvedValue({})
  })

  it('strips the tags of the body for the text part', async () => {
    await service(SMTP).sendEmail({ ...MESSAGE, body: '<p>oi <b>ana</b></p>' })

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'oi ana' }),
    )
  })

  it('builds the text part of a run of `<` in linear time', async () => {
    const body = '<'.repeat(200_000)
    const started = performance.now()

    await service(SMTP).sendEmail({ ...MESSAGE, body })

    expect(performance.now() - started).toBeLessThan(1_000)
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ text: body }),
    )
  })
})

/**
 * The SMTP host is workspace-editable, and the raw verify error
 * (refused, timeout, the greeting line of whatever answered) turned the
 * connection test into a probe of the internal network.
 */
describe('email > connection test answers a coarse status', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('does not echo what the server answered', async () => {
    const verify = vi.fn(async () => {
      throw new Error('Invalid greeting. response=SSH-2.0-OpenSSH_9.6')
    })
    createTransport.mockImplementation(() => ({ verify, close: vi.fn() }))

    expect(await service(SMTP).verifyConnection()).toBe('UNREACHABLE')
  })

  it('tells a refused credential apart', async () => {
    const verify = vi.fn(async () => {
      throw Object.assign(new Error('535 auth failed'), { code: 'EAUTH' })
    })
    createTransport.mockImplementation(() => ({ verify, close: vi.fn() }))

    expect(await service(SMTP).verifyConnection()).toBe('AUTH_FAILED')
  })
})
