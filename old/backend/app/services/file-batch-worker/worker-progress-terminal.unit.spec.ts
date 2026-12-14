import {
  ROW_FILE_BATCH_STATUS,
  TABLE_IMPORT_STATUS,
  TABLE_IMPORT_STEP,
} from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { RowFileBatch } from '#domain/row-file-batch/row-file-batch.entity'
import { RowFileBatchMemoryRepository } from '#repositories/row-file-batch/row-file-batch.memory.repository'
import { RowFileBatchRepository } from '#repositories/row-file-batch/row-file-batch.repository'
import { TableImportMemoryRepository } from '#repositories/table-import/table-import.memory.repository'
import { TableImportRepository } from '#repositories/table-import/table-import.repository'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import { FileBatchSocketContract } from '#services/file-batch-socket/file-batch-socket.contract'
import FileBatchWorkerService from '#services/file-batch-worker/file-batch-worker.service'
import FileBatchRunnerService from '#services/file-batch-worker/internal/file-batch-runner/file-batch-runner.service'
import { FileImportSocketContract } from '#services/file-import-socket/file-import-socket.contract'
import FileImportWorkerService from '#services/file-import-worker/file-import-worker.service'
import { RedisContract } from '#services/redis/redis.contract'
import { StorageContract } from '#services/storage/storage.contract'
import { provide } from '#tests/di-fixtures'
import { seedImport } from '#tests/table-import-fixtures'

/**
 * Both workers write progress one event at a time, without waiting for the previous
 * write, and hold only the last one before the outcome. An earlier write
 * could land after COMPLETED/FAILED and rewrite `RUNNING`: the
 * document got stuck on a bar that never completes. Progress may only
 * match a still active document.
 */

const NOW = new Date('2026-10-16T12:00:00Z')

describe('workers > progress does not rewrite the outcome', () => {
  it('batch upload: progress does not rewrite a finished batch', async () => {
    const batches = new RowFileBatchMemoryRepository()
    const worker = configureServiceTest({
      service: FileBatchWorkerService,
      mocks: [
        provide(FileBatchRunnerService, {}),
        provide(FileBatchSocketContract, {}),
        provide(StorageContract, {}),
        provide(RedisContract, {}),
        provide(RowFileBatchRepository, batches),
        provide(DateContract, new DateFake(NOW)),
      ],
    })
    const pending = RowFileBatch.create({
      id: batches.nextId(),
      table: 'table-1',
      owner: 'user-1',
      entries: [],
    })
    const finished = RowFileBatch.create({
      id: batches.nextId(),
      table: 'table-1',
      owner: 'user-1',
      entries: [],
    })
    await batches.create(pending)
    await batches.create(finished)
    await batches.recordOutcome(finished.id, {
      status: ROW_FILE_BATCH_STATUS.COMPLETED,
      failures: [],
      counters: { processed: 2, total: 2, errors: 0 },
      committedAt: NOW,
    })
    const late = { processed: 1, total: 2, errors: 0 }

    // Private method: the spec proves the effect of the write, which is the fix.
    await worker['persistProgress'](pending.id, late)
    await worker['persistProgress'](finished.id, late)

    expect(await batches.detail(pending.id)).toMatchObject({
      status: ROW_FILE_BATCH_STATUS.RUNNING,
      counters: late,
    })
    expect(await batches.detail(finished.id)).toMatchObject({
      status: ROW_FILE_BATCH_STATUS.COMPLETED,
      counters: { processed: 2, total: 2, errors: 0 },
    })
  })

  it('spreadsheet import: progress does not rewrite a finished import', async () => {
    const tableImports = new TableImportMemoryRepository()
    const worker = configureServiceTest({
      service: FileImportWorkerService,
      mocks: [
        provide(StorageContract, {}),
        provide(FileImportSocketContract, {}),
        provide(RedisContract, {}),
        provide(TableImportRepository, tableImports),
        provide(DateContract, new DateFake(NOW)),
      ],
    })
    const pending = await seedImport(tableImports)
    const finished = await seedImport(tableImports)
    await tableImports.recordOutcome(finished.id, {
      table: 'table-1',
      failures: [],
      total: 2,
      failed: 0,
      committedAt: NOW,
    })
    const late = { processed: 1, total: 2, errors: 0 }
    const step = TABLE_IMPORT_STEP.IMPORTING_RECORDS

    // Private method: the spec proves the effect of the write, which is the fix.
    await worker['persistProgress'](pending.id, step, late)
    await worker['persistProgress'](finished.id, step, late)

    expect(await tableImports.detail(pending.id)).toMatchObject({
      status: TABLE_IMPORT_STATUS.RUNNING,
      step,
      counters: late,
    })
    expect(await tableImports.detail(finished.id)).toMatchObject({
      status: TABLE_IMPORT_STATUS.COMPLETED,
      step: null,
      counters: { processed: 2, total: 2, errors: 0 },
    })
  })
})
