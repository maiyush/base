import { ROW_FILE_BATCH_STATUS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { RowFileBatchMemoryRepository } from '#repositories/row-file-batch/row-file-batch.memory.repository'
import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import {
  FILE_FIELD,
  fileBatchMocks,
  OWNER,
  seedBatch,
  seedUploads,
  STRANGER,
  StubFileBatchQueue,
  TABLE,
  TITLE_FIELD,
} from '#tests/row-file-batch-fixtures'

import WorkspaceFileBatchCommitUseCase from './commit.use-case'

type Payload = Parameters<WorkspaceFileBatchCommitUseCase['execute']>[0]

const UPLOADED = '00000000000000000000dd02'
const FAR_FUTURE = new Date(Date.UTC(2100, 0, 1))

async function setup(owned: ReadonlyArray<string> = []): Promise<{
  readonly batches: RowFileBatchMemoryRepository
  readonly queue: StubFileBatchQueue
  readonly useCase: WorkspaceFileBatchCommitUseCase
}> {
  const batches = new RowFileBatchMemoryRepository()
  const queue = new StubFileBatchQueue()
  const storages = new StorageMemoryRepository()
  await seedUploads(storages, owned)
  return {
    batches,
    queue,
    useCase: configureServiceTest({
      service: WorkspaceFileBatchCommitUseCase,
      mocks: fileBatchMocks({
        batches,
        queue,
        storages,
      }),
    }),
  }
}

function payload(overrides: Partial<Payload> = {}): Payload {
  return {
    slug: TABLE.slug,
    titleFieldId: TITLE_FIELD._id,
    fileFieldId: FILE_FIELD._id,
    entries: [{ storage: UPLOADED, name: 'a.pdf', title: 'Contrato' }],
    actor: actorOf(OWNER),
    ...overrides,
  }
}

describe('file-batch > commit', () => {
  it('loose files: the batch is born planned and takes the job', async () => {
    const { batches, queue, useCase } = await setup([UPLOADED])

    const result = await useCase.execute(payload())

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value.jobId).toBe('job-1')
    expect(queue.enqueued).toEqual([
      {
        batchId: result.value.batchId,
        actorUserId: OWNER,
        // The job speaks the language saved in the owner's account.
        locale: 'pt-BR',
        workspace: null,
      },
    ])
    expect(await batches.detail(result.value.batchId)).toMatchObject({
      table: TABLE._id,
      owner: OWNER,
      status: ROW_FILE_BATCH_STATUS.PENDING,
      archiveStorage: null,
      titleFieldId: TITLE_FIELD._id,
      fileFieldId: FILE_FIELD._id,
      jobId: 'job-1',
      counters: { processed: 0, total: 1, errors: 0 },
      entries: [
        { path: null, storage: UPLOADED, name: 'a.pdf', title: 'Contrato' },
      ],
    })
  })

  it('.zip batch: the plan replaces the entries with the edited titles', async () => {
    const { batches, useCase } = await setup()
    const batch = await seedBatch(batches)

    const result = await useCase.execute(
      payload({
        batchId: batch.id,
        entries: [{ path: 'pasta/b.pdf', name: 'b.pdf', title: 'Editado' }],
      }),
    )

    if (result.isLeft()) throw new Error(result.value.code)
    expect(result.value).toEqual({ batchId: batch.id, jobId: 'job-1' })
    expect(await batches.detail(batch.id)).toMatchObject({
      archiveStorage: '00000000000000000000dd01',
      titleFieldId: TITLE_FIELD._id,
      fileFieldId: FILE_FIELD._id,
      jobId: 'job-1',
      counters: { processed: 0, total: 1, errors: 0 },
      entries: [
        { path: 'pasta/b.pdf', storage: null, name: 'b.pdf', title: 'Editado' },
      ],
    })
  })

  it('a batch already queued answers its job again without enqueuing', async () => {
    const { batches, queue, useCase } = await setup()
    const batch = await seedBatch(batches)
    await batches.claimJob(batch.id, 'job-antigo')

    const result = await useCase.execute(
      payload({
        batchId: batch.id,
        entries: [{ path: 'pasta/a.pdf', name: 'a.pdf', title: 'a' }],
      }),
    )

    expect(result.value).toEqual({ batchId: batch.id, jobId: 'job-antigo' })
    expect(queue.enqueued).toEqual([])
  })

  it('a failed enqueue takes back the batch this call created', async () => {
    const { batches, queue, useCase } = await setup([UPLOADED])
    queue.failure = new Error('redis fora')

    const result = await useCase.execute(payload())

    expect(result.value).toMatchObject({
      status: 500,
      code: 'WORKSPACE_FILE_BATCH_COMMIT_ERROR',
    })
    expect(await batches.listStale(FAR_FUTURE, 10)).toEqual([])
  })

  it('answers 404 for the batch of another user', async () => {
    const { batches, queue, useCase } = await setup()
    const batch = await seedBatch(batches)

    const result = await useCase.execute(
      payload({
        batchId: batch.id,
        actor: actorOf(STRANGER),
        entries: [{ path: 'pasta/a.pdf', name: 'a.pdf', title: 'a' }],
      }),
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'ROW_FILE_BATCH_NOT_FOUND',
    })
    expect(queue.enqueued).toEqual([])
  })

  it('answers 422 for a path that is not in the batch and leaves it as it was', async () => {
    const { batches, useCase } = await setup()
    const batch = await seedBatch(batches)

    const result = await useCase.execute(
      payload({
        batchId: batch.id,
        entries: [{ path: 'pasta/../segredo', name: 'x', title: 'x' }],
      }),
    )

    expect(result.value).toMatchObject({
      status: 422,
      code: 'ROW_FILE_BATCH_ENTRY_UNKNOWN',
    })
    expect(await batches.detail(batch.id)).toMatchObject({
      titleFieldId: null,
      jobId: null,
      counters: { processed: 0, total: 2, errors: 0 },
    })
  })

  it('answers 422 for an upload that is not the actor', async () => {
    const { batches, useCase } = await setup()

    const result = await useCase.execute(payload())

    expect(result.value).toMatchObject({
      status: 422,
      code: 'ROW_FILE_BATCH_ENTRY_UNKNOWN',
    })
    expect(await batches.listStale(FAR_FUTURE, 10)).toEqual([])
  })
})
