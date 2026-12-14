import { describe, expect, it } from 'vitest'

import type { CsvImportJobPayload } from './csv-import-queue.contract'
import { CsvImportQueueContract } from './csv-import-queue.contract'
import { CsvImportQueueFake } from './csv-import-queue.fake'

const JOB: CsvImportJobPayload = {
  slug: 'clientes',
  actorUserId: 'user-1',
  locale: 'pt-BR',
  csvContent: 'nome\nAna',
  workspace: null,
}

describe('CsvImportQueueFake', () => {
  it('honors the contract: it is a CsvImportQueueContract', () => {
    expect(new CsvImportQueueFake()).toBeInstanceOf(CsvImportQueueContract)
  })

  it('returns the payload and the waiting state of the queued job', async () => {
    const queue = new CsvImportQueueFake()

    const jobId = await queue.enqueue(JOB)

    expect(await queue.findPayload(jobId)).toEqual(JOB)
    expect(await queue.findStatus(jobId)).toEqual({
      state: 'waiting',
      progress: null,
    })
  })

  it('each job has its own id', async () => {
    const queue = new CsvImportQueueFake()

    const first = await queue.enqueue(JOB)
    const second = await queue.enqueue(JOB)

    expect(first).not.toBe(second)
    expect(queue.enqueued.size).toBe(2)
  })

  it('an unknown job answers null in the payload and in the state', async () => {
    const queue = new CsvImportQueueFake()

    expect(await queue.findPayload('nao-existe')).toBeNull()
    expect(await queue.findStatus('nao-existe')).toBeNull()
  })

  it('close marca a fila fechada', async () => {
    const queue = new CsvImportQueueFake()

    await queue.close()

    expect(queue.closed).toBe(true)
  })
})
