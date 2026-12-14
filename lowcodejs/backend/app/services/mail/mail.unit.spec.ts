import { describe, expect, it } from 'vitest'

import { MAIL_TEMPLATES, MailContract } from './mail.contract'
import { MailFake } from './mail.fake'

describe('MailFake', () => {
  it('honors the contract: it is a MailContract', () => {
    expect(new MailFake()).toBeInstanceOf(MailContract)
  })

  it('keeps what was sent, in order, and answers success', async () => {
    const mail = new MailFake()

    const first = await mail.sendEmail({
      to: ['a@x.com'],
      subject: 'Um',
      body: '<p>1</p>',
    })
    await mail.sendEmail({ to: ['b@x.com'], subject: 'Dois', body: '2' })

    expect(first.success).toBe(true)
    expect(mail.sent.map((message) => message.subject)).toEqual(['Um', 'Dois'])
  })

  it('fails like the unconfigured SMTP: no retry and no storing', async () => {
    const mail = new MailFake({ unconfigured: true })

    const result = await mail.sendEmail({
      to: ['a@x.com'],
      subject: 'Um',
      body: '1',
    })

    expect(result).toMatchObject({ success: false, retryable: false })
    expect(mail.sent).toEqual([])
    expect(await mail.verifyConnection()).toBe('NOT_CONFIGURED')
  })

  it('o probe responde o resultado configurado', async () => {
    const input = { host: 'smtp.x.com', port: 587, user: 'u', password: 'p' }

    const refused = new MailFake({ probe: 'AUTH_FAILED' })

    expect(await refused.probeSmtp(input)).toBe('AUTH_FAILED')
    expect(refused.probes).toEqual([input])
    expect(await new MailFake().probeSmtp(input)).toBe('OK')
  })

  it('renders the template deterministically, with the name and the data', async () => {
    const body = await new MailFake().buildTemplate({
      template: 'sign-up',
      data: { name: 'Ana' },
      locale: 'en',
    })

    expect(body).toContain('sign-up')
    expect(body).toContain('Ana')
    expect(body).toContain('en')
  })
})

describe('MailContract.isTemplate', () => {
  it('accepts only the templates in the list', () => {
    const mail = new MailFake()

    for (const template of MAIL_TEMPLATES) {
      expect(mail.isTemplate(template)).toBe(true)
    }
    expect(mail.isTemplate('../../_storage/x')).toBe(false)
  })
})
