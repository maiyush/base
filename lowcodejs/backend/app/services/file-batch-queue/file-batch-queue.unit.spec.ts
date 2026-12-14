import { describe, expect, it } from 'vitest'

import type { RowFileBatchJobPayload } from './file-batch-queue.contract'
import { FileBatchQueueContract } from './file-batch-queue.contract'
import { FileBatchQueueFake } from './file-batch-queue.fake'

const JOB: RowFileBatchJobPayload = {
  batchId: 'batch-1',
  actorUserId: 'user-1',
  locale: 'pt-BR',
  workspace: null,
}

describe('FileBatchQueueFake', () => {
  it('honors the contract: it is a FileBatchQueueContract', () => {
    expect(new FileBatchQueueFake()).toBeInstanceOf(FileBatchQueueContract)
  })

  it('returns the payload of the queued job, each with its own id', async () => {
    const queue = new FileBatchQueueFake()

    const first = await queue.enqueue(JOB)
    const second = await queue.enqueue({ ...JOB, batchId: 'batch-2' })

    expect(first).not.toBe(second)
    expect(await queue.findPayload(first)).toEqual(JOB)
    expect((await queue.findPayload(second))?.batchId).toBe('batch-2')
  })

  it('job desconhecido responde null', async () => {
    expect(await new FileBatchQueueFake().findPayload('nao-existe')).toBeNull()
  })

  it('close marca a fila fechada', async () => {
    const queue = new FileBatchQueueFake()

    await queue.close()

    expect(queue.closed).toBe(true)
  })
})
