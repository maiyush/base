import {
  right,
  STORAGE_LOCATION,
  STORAGE_OPTIMIZATION,
} from '@lowcodejs/shared'
import type {
  Either,
  Field,
  RowFileBatchEntry,
  Table,
  ArchiveOpenRefusal,
} from '@lowcodejs/shared'
import type { ServiceMock } from 'fastify-decorators/testing'

import { FieldFactory } from '#database/factories/field.factory'
import { TableFactory } from '#database/factories/table.factory'
import type { RowFileBatchCreateInput } from '#domain/row-file-batch/row-file-batch.entity'
import { RowFileBatch } from '#domain/row-file-batch/row-file-batch.entity'
import { Storage } from '#domain/storage/storage.entity'
import type { RowFileBatchMemoryRepository } from '#repositories/row-file-batch/row-file-batch.memory.repository'
import { RowFileBatchRepository } from '#repositories/row-file-batch/row-file-batch.repository'
import type { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { TableRepository } from '#repositories/table/table.repository'
import type { OpenArchive } from '#services/archive-reader/archive-reader.service'
import ArchiveReaderService from '#services/archive-reader/archive-reader.service'
import type { RowFileBatchJobPayload } from '#services/file-batch-queue/file-batch-queue.contract'
import { FileBatchQueueContract } from '#services/file-batch-queue/file-batch-queue.contract'
import RowService from '#services/row/row.service'
import type { StorageSaveBufferInput } from '#services/storage/storage.contract'
import { StorageContract } from '#services/storage/storage.contract'
import { provide } from '#tests/di-fixtures'

/** Ids as the validator lets them through (ObjectId hex). */
export const OWNER = '00000000000000000000aa01'
export const STRANGER = '00000000000000000000aa02'
export const TITLE_FIELD: Field = FieldFactory.makeTextShortField({
  _id: '00000000000000000000bb01',
  slug: 'titulo',
})
export const FILE_FIELD: Field = FieldFactory.makeFileField({
  _id: '00000000000000000000bb02',
  slug: 'anexo',
})
export const TABLE: Table = TableFactory.makeTable({
  _id: '00000000000000000000cc01',
  slug: 'documentos',
  fields: [TITLE_FIELD, FILE_FIELD],
})

/** An entry still inside the `.zip`. */
export function zipEntry(name: string): RowFileBatchEntry {
  return { path: `pasta/${name}`, storage: null, name, title: name }
}

/** A live batch of `OWNER` on `TABLE`, opened by the `.zip` route. */
export async function seedBatch(
  batches: RowFileBatchMemoryRepository,
  overrides: Partial<RowFileBatchCreateInput> = {},
): Promise<RowFileBatch> {
  const batch = RowFileBatch.create({
    id: batches.nextId(),
    table: TABLE._id,
    owner: OWNER,
    archiveStorage: '00000000000000000000dd01',
    entries: [zipEntry('a.pdf'), zipEntry('b.pdf')],
    ...overrides,
  })
  await batches.create(batch)
  return batch
}

/** The queue as the commit sees it: what was enqueued, or a failure. */
export class StubFileBatchQueue {
  readonly enqueued: RowFileBatchJobPayload[] = []
  failure: Error | null = null

  async enqueue(payload: RowFileBatchJobPayload): Promise<string> {
    if (this.failure) throw this.failure
    this.enqueued.push(payload)
    return `job-${this.enqueued.length}`
  }
}

/** The storage as the file batch routes see it. */
export class StubBatchStorage {
  readonly saved: StorageSaveBufferInput[] = []

  async saveBuffer(input: StorageSaveBufferInput): Promise<string> {
    this.saved.push(input)
    return '00000000000000000000dd09'
  }
}

/** Finished uploads of `owner` under these ids, as the commit checks them. */
export async function seedUploads(
  storages: StorageMemoryRepository,
  ids: ReadonlyArray<string>,
  owner: string = OWNER,
): Promise<void> {
  for (const id of ids) {
    await storages.create(
      Storage.stored({
        id,
        filename: `acme/${id}.pdf`,
        mimetype: 'application/pdf',
        originalName: `${id}.pdf`,
        size: 10,
        location: STORAGE_LOCATION.LOCAL,
        partSize: null,
        optimization: STORAGE_OPTIMIZATION.SKIPPED,
        owner,
      }),
    )
  }
}

/** A `.zip` that opens with these entries. */
export class StubArchiveReader {
  constructor(private readonly names: ReadonlyArray<string>) {}

  async open(): Promise<Either<ArchiveOpenRefusal, OpenArchive>> {
    return right({
      entries: this.names.map((name) => ({ path: `pasta/${name}`, name })),
      read: async () => right(Buffer.alloc(0)),
    })
  }
}

/** Only `TABLE` exists, live. */
export const tables = {
  activeDetailBySlug: async (slug: string): Promise<Table | null> => {
    if (slug === TABLE.slug) return TABLE
    return null
  },
}

/** The collaborators of the file batch use-cases, over the given doubles. */
export function fileBatchMocks(input: {
  readonly batches: RowFileBatchMemoryRepository
  readonly queue?: StubFileBatchQueue
  readonly storage?: StubBatchStorage
  readonly storages?: StorageMemoryRepository
  readonly archive?: StubArchiveReader
}): ServiceMock[] {
  return [
    provide(RowFileBatchRepository, input.batches),
    provide(TableRepository, tables),
    provide(FileBatchQueueContract, input.queue ?? new StubFileBatchQueue()),
    provide(StorageContract, input.storage ?? new StubBatchStorage()),
    // Only the commit reads the uploads; the other routes never reach it.
    provide(StorageRepository, input.storages ?? {}),
    provide(ArchiveReaderService, input.archive ?? new StubArchiveReader([])),
    // No other required field: the pre-check only asks about those.
    provide(RowService, { requiresValueOnCreate: (): boolean => true }),
  ]
}
