import { ROW_FILE_BATCH_STATUS } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import type { RowFileBatchCreateInput } from '#domain/row-file-batch/row-file-batch.entity'
import { RowFileBatch } from '#domain/row-file-batch/row-file-batch.entity'
import { stores } from '#tests/stores-fixtures'

import { RowFileBatchMemoryRepository } from './row-file-batch.memory.repository'
import RowFileBatchMongoRepository from './row-file-batch.mongo.repository'
import type { RowFileBatchRepository } from './row-file-batch.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): RowFileBatchRepository =>
    getInstanceByToken<RowFileBatchRepository>(RowFileBatchMongoRepository),
  memory: (): RowFileBatchRepository => new RowFileBatchMemoryRepository(),
} satisfies Record<string, () => RowFileBatchRepository>

const OWNER = new ObjectId().toHexString()
const TABLE = new ObjectId().toHexString()
const FAR_FUTURE = new Date(Date.UTC(2100, 0, 1))

describe.each(Object.entries(IMPLEMENTATIONS))(
  'RowFileBatchRepository (%s)',
  (_name, make) => {
    let batches: RowFileBatchRepository

    beforeEach(async () => {
      await stores.rowFileBatches.collection().deleteMany({})
      batches = make()
    })

    async function seed(
      overrides: Partial<RowFileBatchCreateInput> = {},
    ): Promise<RowFileBatch> {
      const batch = RowFileBatch.create({
        id: batches.nextId(),
        table: TABLE,
        owner: OWNER,
        entries: [{ path: 'a.pdf', storage: null, name: 'a.pdf', title: 'a' }],
        ...overrides,
      })
      await batches.create(batch)
      return batch
    }

    it('create then detail returns the stored batch with the defaults', async () => {
      const batch = await seed()

      expect(await batches.detail(batch.id)).toMatchObject({
        _id: batch.id,
        table: TABLE,
        owner: OWNER,
        status: ROW_FILE_BATCH_STATUS.PENDING,
        jobId: null,
        archiveStorage: null,
        titleFieldId: null,
        failures: [],
        committedAt: null,
        counters: { processed: 0, total: 1, errors: 0 },
        entries: [{ path: 'a.pdf', storage: null, name: 'a.pdf', title: 'a' }],
      })
    })

    it('findOwned answers only the owner, on the table of the batch', async () => {
      const batch = await seed()
      const other = new ObjectId().toHexString()

      expect(
        (await batches.findOwned({ id: batch.id, owner: OWNER, table: TABLE }))
          ?.id,
      ).toBe(batch.id)
      expect(
        await batches.findOwned({ id: batch.id, owner: other, table: TABLE }),
      ).toBeNull()
      expect(
        await batches.detailOwned({ id: batch.id, owner: OWNER, table: other }),
      ).toBeNull()
    })

    it('savePlan writes the plan and leaves a claimed job alone', async () => {
      const batch = await seed()
      await batches.claimJob(batch.id, 'job-1')
      const title = new ObjectId().toHexString()
      const file = new ObjectId().toHexString()
      batch.plan({
        entries: [
          { path: 'a.pdf', storage: null, name: 'a.pdf', title: 'A' },
          { path: 'b.pdf', storage: null, name: 'b.pdf', title: 'B' },
        ],
        titleFieldId: title,
        fileFieldId: file,
      })

      await batches.savePlan(batch)

      expect(await batches.detail(batch.id)).toMatchObject({
        titleFieldId: title,
        fileFieldId: file,
        jobId: 'job-1',
        counters: { processed: 0, total: 2, errors: 0 },
      })
    })

    it('claimJob sets the job once; the second caller loses', async () => {
      const batch = await seed()

      expect(await batches.claimJob(batch.id, 'job-1')).toBe(true)
      expect(await batches.claimJob(batch.id, 'job-2')).toBe(false)
      expect(await batches.jobIdOf(batch.id)).toBe('job-1')
    })

    it('recordProgress turns an active batch RUNNING and leaves a finished one', async () => {
      const active = await seed()
      const finished = await seed()
      await batches.recordOutcome(finished.id, {
        status: ROW_FILE_BATCH_STATUS.COMPLETED,
        failures: [],
        counters: { processed: 1, total: 1, errors: 0 },
        committedAt: FAR_FUTURE,
      })
      const counters = { processed: 1, total: 1, errors: 0 }

      await batches.recordProgress(active.id, counters)
      await batches.recordProgress(finished.id, {
        processed: 0,
        total: 1,
        errors: 0,
      })

      expect(await batches.detail(active.id)).toMatchObject({
        status: ROW_FILE_BATCH_STATUS.RUNNING,
        counters,
      })
      expect(await batches.detail(finished.id)).toMatchObject({
        status: ROW_FILE_BATCH_STATUS.COMPLETED,
        counters: { processed: 1, total: 1, errors: 0 },
      })
    })

    it('recordOutcome writes the end of the run and drops the archive', async () => {
      const archive = new ObjectId().toHexString()
      const batch = await seed({ archiveStorage: archive })

      await batches.recordOutcome(batch.id, {
        status: ROW_FILE_BATCH_STATUS.PARTIAL,
        failures: [{ name: 'a.pdf', reason: 'falhou' }],
        counters: { processed: 1, total: 1, errors: 1 },
        committedAt: FAR_FUTURE,
      })

      expect(await batches.detail(batch.id)).toMatchObject({
        status: ROW_FILE_BATCH_STATUS.PARTIAL,
        archiveStorage: null,
        failures: [{ name: 'a.pdf', reason: 'falhou' }],
        counters: { processed: 1, total: 1, errors: 1 },
        committedAt: FAR_FUTURE,
      })
    })

    it('markFailed and releaseArchive change only their field', async () => {
      const archive = new ObjectId().toHexString()
      const batch = await seed({ archiveStorage: archive })

      await batches.markFailed(batch.id)
      expect(await batches.detail(batch.id)).toMatchObject({
        status: ROW_FILE_BATCH_STATUS.FAILED,
        archiveStorage: archive,
      })

      await batches.releaseArchive(batch.id)
      expect(await batches.detail(batch.id)).toMatchObject({
        status: ROW_FILE_BATCH_STATUS.FAILED,
        archiveStorage: null,
      })
    })

    it('recordEntryStorages writes each storage at its position', async () => {
      const storage = new ObjectId().toHexString()
      const batch = await seed({
        entries: [
          { path: 'a.pdf', storage: null, name: 'a.pdf', title: 'a' },
          { path: 'b.pdf', storage: null, name: 'b.pdf', title: 'b' },
        ],
      })

      await batches.recordEntryStorages(batch.id, [{ index: 1, storage }])

      const stored = await batches.detail(batch.id)
      expect(stored?.entries.map((entry) => entry.storage)).toEqual([
        null,
        storage,
      ])
    })

    it('listStale leaves RUNNING out and stops at the limit', async () => {
      const running = await seed()
      await batches.recordProgress(running.id, {
        processed: 0,
        total: 1,
        errors: 0,
      })
      await seed()
      await seed()

      const stale = await batches.listStale(FAR_FUTURE, 1)
      const all = await batches.listStale(FAR_FUTURE, 10)

      expect(stale).toHaveLength(1)
      expect(all.map((batch) => batch._id)).not.toContain(running.id)
      expect(all).toHaveLength(2)
    })

    it('delete removes the batch', async () => {
      const batch = await seed()

      await batches.delete(batch.id)

      expect(await batches.detail(batch.id)).toBeNull()
    })
  },
)
