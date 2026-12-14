import type { Actor } from '@lowcodejs/shared'
import { ROW_FILE_BATCH_STATUS } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { RowFileBatchMemoryRepository } from '#repositories/row-file-batch/row-file-batch.memory.repository'
import { actorOf } from '#tests/actor-fixtures'
import {
  fileBatchMocks,
  OWNER,
  StubArchiveReader,
  StubBatchStorage,
  TABLE,
} from '#tests/row-file-batch-fixtures'

import WorkspaceFileBatchUploadUseCase from './upload.use-case'

function setup(): {
  readonly batches: RowFileBatchMemoryRepository
  readonly storage: StubBatchStorage
  readonly useCase: WorkspaceFileBatchUploadUseCase
} {
  const batches = new RowFileBatchMemoryRepository()
  const storage = new StubBatchStorage()
  return {
    batches,
    storage,
    useCase: configureServiceTest({
      service: WorkspaceFileBatchUploadUseCase,
      mocks: fileBatchMocks({
        batches,
        storage,
        archive: new StubArchiveReader(['Contrato 1.pdf', 'b.png']),
      }),
    }),
  }
}

function zip(filename = 'lote.zip'): {
  slug: string
  filename: string
  buffer: Buffer
  actor: Actor
} {
  return {
    slug: TABLE.slug,
    filename,
    buffer: Buffer.from('PK'),
    actor: actorOf(OWNER),
  }
}

describe('file-batch > archive', () => {
  it('opens a PENDING batch of the actor with the entries of the .zip', async () => {
    const { batches, storage, useCase } = setup()

    const result = await useCase.execute(zip())

    if (result.isLeft()) throw new Error(result.value.code)
    expect(await batches.detail(result.value._id)).toEqual(result.value)
    expect(result.value).toMatchObject({
      table: TABLE._id,
      owner: OWNER,
      status: ROW_FILE_BATCH_STATUS.PENDING,
      archiveStorage: '00000000000000000000dd09',
      jobId: null,
      counters: { processed: 0, total: 2, errors: 0 },
      entries: [
        {
          path: 'pasta/Contrato 1.pdf',
          storage: null,
          name: 'Contrato 1.pdf',
          title: 'Contrato 1',
        },
        { path: 'pasta/b.png', storage: null, name: 'b.png', title: 'b' },
      ],
    })
    expect(storage.saved).toHaveLength(1)
  })

  it('answers 404 for a table that does not exist and stores nothing', async () => {
    const { batches, storage, useCase } = setup()

    const result = await useCase.execute({ ...zip(), slug: 'outra' })

    expect(result.value).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
    expect(await batches.listStale(new Date(Date.UTC(2100, 0, 1)), 10)).toEqual(
      [],
    )
    expect(storage.saved).toEqual([])
  })

  it('answers 400 for anything but a .zip', async () => {
    const { batches, useCase } = setup()

    const result = await useCase.execute(zip('lote.rar'))

    expect(result.value).toMatchObject({
      status: 400,
      code: 'ARCHIVE_EXTENSION_INVALID',
    })
    expect(await batches.listStale(new Date(Date.UTC(2100, 0, 1)), 10)).toEqual(
      [],
    )
  })
})
