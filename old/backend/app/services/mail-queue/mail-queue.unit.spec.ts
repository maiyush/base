import { describe, expect, it } from 'vitest'

import { MailQueueContract } from './mail-queue.contract'
import { MailQueueFake } from './mail-queue.fake'

const JOB = {
  template: 'notification',
  data: {},
  to: ['ana@example.com'],
  subject: 'Oi',
  locale: 'pt-BR',
} as const

describe('MailQueueFake', () => {
  it('honors the contract: it is a MailQueueContract', () => {
    expect(new MailQueueFake()).toBeInstanceOf(MailQueueContract)
  })

  it('separates the environment e-mail from the account e-mail, each with its own id', async () => {
    const queue = new MailQueueFake()

    const first = await queue.enqueue(JOB)
    const second = await queue.enqueue(JOB)
    await queue.enqueueAccountEmail(JOB)

    expect(first).not.toBe(second)
    expect(queue.enqueued).toEqual([JOB, JOB])
    expect(queue.accountEmails).toEqual([JOB])
  })

  it('close marca a fila fechada', async () => {
    const queue = new MailQueueFake()

    await queue.close()

    expect(queue.closed).toBe(true)
  })
})
