import { describe, expect, it } from 'vitest'

import { StorageOptimizationQueueContract } from './storage-optimization-queue.contract'
import { StorageOptimizationQueueFake } from './storage-optimization-queue.fake'

describe('StorageOptimizationQueueFake', () => {
  it('honors the contract: it is a StorageOptimizationQueueContract', () => {
    expect(new StorageOptimizationQueueFake()).toBeInstanceOf(
      StorageOptimizationQueueContract,
    )
  })

  it('keeps each file to convert, each job with its own id', async () => {
    const queue = new StorageOptimizationQueueFake()

    const first = await queue.enqueue({ storageId: 'file-1', workspace: null })
    const second = await queue.enqueue({ storageId: 'file-2' })

    expect(first).not.toBe(second)
    expect(queue.enqueued.map((job) => job.storageId)).toEqual([
      'file-1',
      'file-2',
    ])
  })

  it('close marca a fila fechada', async () => {
    const queue = new StorageOptimizationQueueFake()

    await queue.close()

    expect(queue.closed).toBe(true)
  })
})
