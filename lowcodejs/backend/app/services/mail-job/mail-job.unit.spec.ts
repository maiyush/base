import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import type { MailJobPayload } from '#services/mail-queue/mail-queue.contract'
import { SecretCryptoContract } from '#services/secret-crypto/secret-crypto.contract'
import SecretCryptoService from '#services/secret-crypto/secret-crypto.service'
import { fromContainer, provide } from '#tests/di-fixtures'

import MailJobService from './mail-job.service'

const crypto = fromContainer<SecretCryptoContract>(SecretCryptoService)

const NOW = new Date('2026-10-27T12:00:10.000Z')

function service(at: Date = NOW): MailJobService {
  return configureServiceTest({
    service: MailJobService,
    mocks: [
      provide(DateContract, new DateFake(at)),
      provide(SecretCryptoContract, crypto()),
    ],
  })
}

const PAYLOAD: MailJobPayload = {
  template: 'recovery-code',
  data: { name: 'Ana', code: '123456' },
  to: ['ana@example.com'],
  subject: 'Seu codigo',
  locale: 'pt-BR',
  recipientIds: ['507f1f77bcf86cd799439011'],
}

/**
 * The job that goes through Redis carries no address, name or code in the clear
 * (`backend.md` §5.7 items 13 and 14): the recipients and the template data are
 * sealed with the application key, and the id is the same for the same send.
 */
describe('MailJobService', () => {
  it('seals the recipients and the data: nothing personal in the stored job', () => {
    const { stored } = service().build(PAYLOAD)

    const text = JSON.stringify(stored)
    expect(text).not.toContain('ana@example.com')
    expect(text).not.toContain('Ana')
    expect(text).not.toContain('123456')
    expect(stored.template).toBe('recovery-code')
    expect(stored.recipientIds).toEqual(PAYLOAD.recipientIds)
  })

  it('opens what it sealed', async () => {
    const jobs = service()

    const opened = jobs.open(jobs.build(PAYLOAD).stored)

    expect(opened).toEqual({ to: PAYLOAD.to, data: PAYLOAD.data })
  })

  it('refuses an envelope that does not open', async () => {
    const jobs = service()
    const { stored } = jobs.build(PAYLOAD)

    expect(jobs.open({ ...stored, sealed: 'enc:v2:x:y:z' })).toBeNull()
  })

  it('gives the same send the same id inside the minute, another one after it', () => {
    const first = service().build(PAYLOAD).jobId
    const again = service(new Date('2026-10-27T12:00:50.000Z')).build(
      PAYLOAD,
    ).jobId
    const later = service(new Date('2026-10-27T12:01:10.000Z')).build(
      PAYLOAD,
    ).jobId
    const other = service().build({ ...PAYLOAD, to: ['bia@example.com'] }).jobId

    expect(again).toBe(first)
    expect(later).not.toBe(first)
    expect(other).not.toBe(first)
    // BullMQ refuses `:` in a custom id.
    expect(first).not.toContain(':')
  })
})
