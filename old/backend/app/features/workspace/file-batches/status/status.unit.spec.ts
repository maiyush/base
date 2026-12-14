import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { RowFileBatchMemoryRepository } from '#repositories/row-file-batch/row-file-batch.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import {
  fileBatchMocks,
  OWNER,
  seedBatch,
  STRANGER,
  TABLE,
} from '#tests/row-file-batch-fixtures'

import WorkspaceFileBatchStatusUseCase from './status.use-case'

function setup(): {
  readonly batches: RowFileBatchMemoryRepository
  readonly useCase: WorkspaceFileBatchStatusUseCase
} {
  const batches = new RowFileBatchMemoryRepository()
  return {
    batches,
    useCase: configureServiceTest({
      service: WorkspaceFileBatchStatusUseCase,
      mocks: fileBatchMocks({ batches }),
    }),
  }
}

describe('file-batch > status', () => {
  it('answers the stored batch to its owner', async () => {
    const { batches, useCase } = setup()
    const batch = await seedBatch(batches)

    const result = await useCase.execute({
      slug: TABLE.slug,
      batchId: batch.id,
      actor: actorOf(OWNER),
    })

    expect(result.isRight()).toBe(true)
    expect(result.value).toEqual(await batches.detail(batch.id))
  })

  it('answers 404, not 403, to another user', async () => {
    const { batches, useCase } = setup()
    const batch = await seedBatch(batches)

    const result = await useCase.execute({
      slug: TABLE.slug,
      batchId: batch.id,
      actor: actorOf(STRANGER),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'ROW_FILE_BATCH_NOT_FOUND',
    })
  })

  it('answers 404 for a batch of another table than the URL', async () => {
    const { batches, useCase } = setup()
    const batch = await seedBatch(batches, {
      table: '00000000000000000000cc09',
    })

    const result = await useCase.execute({
      slug: TABLE.slug,
      batchId: batch.id,
      actor: actorOf(OWNER),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'ROW_FILE_BATCH_NOT_FOUND',
    })
  })

  it('answers 404 with the batch code when the table does not exist', async () => {
    const { batches, useCase } = setup()
    const batch = await seedBatch(batches)

    const result = await useCase.execute({
      slug: 'outra',
      batchId: batch.id,
      actor: actorOf(OWNER),
    })

    expect(result.value).toMatchObject({
      status: 404,
      code: 'ROW_FILE_BATCH_NOT_FOUND',
    })
  })
})
