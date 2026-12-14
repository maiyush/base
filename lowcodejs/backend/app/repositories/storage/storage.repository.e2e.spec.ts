import {
  STORAGE_LOCATION,
  STORAGE_MIGRATION_STATUS,
  STORAGE_OPTIMIZATION,
  STORAGE_STATUS,
} from '@lowcodejs/shared'
import type { TStorageLocation } from '@lowcodejs/shared'
import { getInstanceByToken } from 'fastify-decorators'
import { ObjectId } from 'mongodb'
import { beforeEach, describe, expect, it } from 'vitest'

import type { StorageOpenUploadInput } from '#domain/storage/storage.entity'
import { Storage } from '#domain/storage/storage.entity'
import { stores } from '#tests/stores-fixtures'

import { StorageMemoryRepository } from './storage.memory.repository'
import StorageMongoRepository from './storage.mongo.repository'
import type { StorageRepository } from './storage.repository'

/**
 * The same cases on both implementations (`domain.md` §5.4): the memory one
 * the use-case unit specs trust has to answer like the Mongo one.
 */
const IMPLEMENTATIONS = {
  mongo: (): StorageRepository =>
    getInstanceByToken<StorageRepository>(StorageMongoRepository),
  memory: (): StorageRepository => new StorageMemoryRepository(),
} satisfies Record<string, () => StorageRepository>

const ALICE = new ObjectId().toHexString()
const BOB = new ObjectId().toHexString()
const FAR_PAST = new Date(Date.UTC(2000, 0, 1))
const FAR_FUTURE = new Date(Date.UTC(2100, 0, 1))

describe.each(Object.entries(IMPLEMENTATIONS))(
  'StorageRepository (%s)',
  (_name, make) => {
    let storages: StorageRepository

    beforeEach(async () => {
      await stores.storages.collection().deleteMany({})
      storages = make()
    })

    async function open(
      overrides: Partial<StorageOpenUploadInput> = {},
    ): Promise<Storage> {
      const id = storages.nextId()
      const storage = Storage.openUpload({
        id,
        filename: `acme/${id}.pdf`,
        mimetype: 'application/pdf',
        originalName: 'contrato.pdf',
        size: 100,
        location: STORAGE_LOCATION.LOCAL,
        uploadId: 'upload-1',
        partSize: 8,
        optimization: STORAGE_OPTIMIZATION.SKIPPED,
        owner: ALICE,
        ...overrides,
      })
      await storages.create(storage)
      return storage
    }

    async function stored(
      owner: string = ALICE,
      location: TStorageLocation = STORAGE_LOCATION.LOCAL,
    ): Promise<string> {
      return storages.recordStored({
        filename: `acme/${new ObjectId().toHexString()}.png`,
        mimetype: 'image/png',
        originalName: 'foto.png',
        size: 10,
        location,
        partSize: null,
        optimization: STORAGE_OPTIMIZATION.PENDING,
        owner,
      })
    }

    it('create then detail answers the stored file with its defaults', async () => {
      const storage = await open()

      expect(await storages.detail(storage.id)).toMatchObject({
        _id: storage.id,
        filename: storage.snapshot().filename,
        url: expect.stringContaining(
          '/storage/'.concat(storage.snapshot().filename),
        ),
        status: STORAGE_STATUS.PENDING,
        uploadId: 'upload-1',
        size: 100,
        migration_status: STORAGE_MIGRATION_STATUS.IDLE,
        owner: ALICE,
        trashed: false,
      })
    })

    it('findPendingOwned answers only the owner open upload', async () => {
      const storage = await open()
      const done = await stored()

      const found = await storages.findPendingOwned({
        id: storage.id,
        owner: ALICE,
      })

      expect(found?.snapshot()).toEqual(storage.snapshot())
      expect(
        await storages.findPendingOwned({ id: storage.id, owner: BOB }),
      ).toBeNull()
      expect(
        await storages.findPendingOwned({ id: done, owner: ALICE }),
      ).toBeNull()
    })

    it('claimCompletion writes the completed upload once', async () => {
      const storage = await open()
      const completed = storage.complete(64)
      if (completed.isLeft()) throw new Error(completed.value.code)

      const claimed = await storages.claimCompletion(completed.value)

      expect(claimed).toMatchObject({
        _id: storage.id,
        status: STORAGE_STATUS.UPLOADED,
        size: 64,
        uploadId: null,
      })
      expect(await storages.detail(storage.id)).toEqual(claimed)
      expect(await storages.claimCompletion(completed.value)).toBeNull()
    })

    it('findUploaded and findVisible scope by owner unless privileged', async () => {
      const pending = await open()
      const done = await stored()

      expect(
        (await storages.findUploaded({ id: done, owner: ALICE }))?._id,
      ).toBe(done)
      expect(await storages.findUploaded({ id: done, owner: BOB })).toBeNull()
      expect(
        (await storages.findUploaded({ id: done, owner: null }))?._id,
      ).toBe(done)
      expect(
        await storages.findUploaded({ id: pending.id, owner: null }),
      ).toBeNull()
      expect(
        (await storages.findVisible({ id: pending.id, owner: ALICE }))?._id,
      ).toBe(pending.id)
      expect(
        await storages.findVisible({ id: pending.id, owner: BOB }),
      ).toBeNull()
    })

    it('hasSettledOwned is true only past the upload, for the owner', async () => {
      const pending = await open()
      const done = await stored()

      expect(await storages.hasSettledOwned({ id: done, owner: ALICE })).toBe(
        true,
      )
      expect(await storages.hasSettledOwned({ id: done, owner: BOB })).toBe(
        false,
      )
      expect(
        await storages.hasSettledOwned({ id: pending.id, owner: ALICE }),
      ).toBe(false)
    })

    it('uploadedOwnedIds keeps the owner finished uploads only', async () => {
      const pending = await open()
      const mine = await stored(ALICE)
      const theirs = await stored(BOB)

      const owned = await storages.uploadedOwnedIds(
        [pending.id, mine, theirs],
        ALICE,
      )

      expect([...owned]).toEqual([mine])
      expect((await storages.uploadedOwnedIds([], ALICE)).size).toBe(0)
    })

    it('findActive and findActiveByFilename answer the live file', async () => {
      const storage = await open()

      expect((await storages.findActive(storage.id))?._id).toBe(storage.id)
      expect(
        (await storages.findActiveByFilename(storage.snapshot().filename))?._id,
      ).toBe(storage.id)
      expect(await storages.findActiveByFilename('nada.pdf')).toBeNull()
    })

    it('listChanges leaves open uploads out, by owner and since', async () => {
      await open()
      const first = await stored(ALICE)
      const second = await stored(BOB)

      const all = await storages.listChanges({ owner: null, limit: 10 })
      const mine = await storages.listChanges({ owner: ALICE, limit: 10 })
      const page = await storages.listChanges({ owner: null, limit: 1 })

      // Two writes can share a millisecond: the order between them is the
      // database's, so the page is checked by size and the rest by set.
      expect(all.map((item) => item._id).sort()).toEqual([first, second].sort())
      expect(mine.map((item) => item._id)).toEqual([first])
      expect(page).toHaveLength(1)
      expect(
        await storages.listChanges({
          owner: null,
          since: FAR_FUTURE,
          limit: 10,
        }),
      ).toEqual([])
      expect(
        await storages.listChanges({ owner: null, since: FAR_PAST, limit: 10 }),
      ).toHaveLength(2)
    })

    it('listPendingCreatedBefore answers the open uploads older than the cutoff', async () => {
      const pending = await open()
      await stored()

      expect(
        (await storages.listPendingCreatedBefore(FAR_FUTURE)).map(
          (item) => item._id,
        ),
      ).toEqual([pending.id])
      expect(await storages.listPendingCreatedBefore(FAR_PAST)).toEqual([])
    })

    it('records the WebP conversion and its failure', async () => {
      const done = await stored()
      const other = await stored()

      expect((await storages.findAwaitingOptimization(done))?._id).toBe(done)

      await storages.recordOptimized(done, 7)
      await storages.recordOptimizationFailed(other)

      expect(await storages.detail(done)).toMatchObject({
        size: 7,
        mimetype: 'image/webp',
        optimization: STORAGE_OPTIMIZATION.DONE,
      })
      expect(await storages.detail(other)).toMatchObject({
        optimization: STORAGE_OPTIMIZATION.FAILED,
      })
      expect(await storages.findAwaitingOptimization(done)).toBeNull()
      expect(
        await storages.recordOptimized(new ObjectId().toHexString(), 1),
      ).toBeNull()
    })

    it('marks the migration steps and counts them', async () => {
      const moved = await stored(ALICE, STORAGE_LOCATION.LOCAL)
      const failed = await stored(ALICE, STORAGE_LOCATION.LOCAL)
      const stuck = await stored(ALICE, STORAGE_LOCATION.LOCAL)
      const at = new Date(Date.UTC(2026, 5, 1))

      await storages.markMigrating(moved, STORAGE_LOCATION.LOCAL)
      await storages.markMigrated(moved, STORAGE_LOCATION.S3, at)
      await storages.markMigrationFailed(failed, STORAGE_LOCATION.LOCAL)
      await storages.markMigrating(stuck, STORAGE_LOCATION.LOCAL)

      expect(await storages.detail(moved)).toMatchObject({
        location: STORAGE_LOCATION.S3,
        migration_status: STORAGE_MIGRATION_STATUS.IDLE,
        migrated_at: at,
      })
      expect(await storages.countAtLocation(STORAGE_LOCATION.S3)).toBe(1)
      expect(await storages.countAtLocation(STORAGE_LOCATION.LOCAL)).toBe(2)
      expect(await storages.countMigratedTo(STORAGE_LOCATION.S3)).toBe(1)
      expect(await storages.countMigratedTo(STORAGE_LOCATION.LOCAL)).toBe(0)
      expect(
        await storages.countByMigrationStatus(STORAGE_MIGRATION_STATUS.FAILED),
      ).toBe(1)
      expect(await storages.idsWithFailedMigration()).toEqual([failed])
      expect(await storages.idsAtLocation(STORAGE_LOCATION.LOCAL)).toEqual(
        [failed, stuck].sort(),
      )

      expect(await storages.failInterruptedMigrations()).toBe(1)
      expect(await storages.detail(stuck)).toMatchObject({
        migration_status: STORAGE_MIGRATION_STATUS.FAILED,
      })
    })

    it('delete removes the file; deletePending only an open upload', async () => {
      const pending = await open()
      const done = await stored()

      expect(await storages.deletePending(done)).toBe(false)
      expect(await storages.deletePending(pending.id)).toBe(true)
      expect(await storages.detail(pending.id)).toBeNull()
      expect(await storages.detail(done)).not.toBeNull()

      await storages.delete(done)

      expect(await storages.detail(done)).toBeNull()
    })
  },
)
