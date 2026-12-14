import { describe, expect, it } from 'vitest'

import type { FileImportJobPayload } from './file-import-queue.contract'
import { FileImportQueueContract } from './file-import-queue.contract'
import { FileImportQueueFake } from './file-import-queue.fake'

const JOB: FileImportJobPayload = {
  importId: 'import-1',
  actorUserId: 'user-1',
  locale: 'pt-BR',
  workspace: null,
}

describe('FileImportQueueFake', () => {
  it('honors the contract: it is a FileImportQueueContract', () => {
    expect(new FileImportQueueFake()).toBeInstanceOf(FileImportQueueContract)
  })

  it('enqueues under the id the caller already claimed', async () => {
    const queue = new FileImportQueueFake()
    const claimed = queue.nextJobId()

    const jobId = await queue.enqueue({ ...JOB, jobId: claimed })

    expect(jobId).toBe(claimed)
    expect(await queue.findPayload(claimed)).toEqual({ ...JOB, jobId: claimed })
  })

  it('without a claimed id, picks a new one that does not repeat', async () => {
    const queue = new FileImportQueueFake()
    const claimed = queue.nextJobId()

    const jobId = await queue.enqueue(JOB)

    expect(jobId).not.toBe(claimed)
    expect((await queue.findPayload(jobId))?.jobId).toBe(jobId)
  })

  it('job desconhecido responde null', async () => {
    expect(await new FileImportQueueFake().findPayload('nao-existe')).toBeNull()
  })

  it('close marca a fila fechada', async () => {
    const queue = new FileImportQueueFake()

    await queue.close()

    expect(queue.closed).toBe(true)
  })
})
