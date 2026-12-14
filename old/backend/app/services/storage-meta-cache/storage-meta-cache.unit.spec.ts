/// <reference types="vite/client" />
import { STORAGE_LOCATION, STORAGE_OPTIMIZATION } from '@lowcodejs/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { StorageMemoryRepository } from '#repositories/storage/storage.memory.repository'
import DateService from '#services/date/date.service'
import StorageMetaCacheService, {
  STORAGE_META_CACHE_MAX,
} from '#services/storage-meta-cache/storage-meta-cache.service'

/** A repository whose lookup fails, as a database that went down. */
class FailingStorageRepository extends StorageMemoryRepository {
  override async findActiveByFilename(): Promise<never> {
    throw new Error('mongo down')
  }
}

/**
 * A new instance per case, over the in-memory repository and the real clock
 * (the TTL is checked with the vitest fake `Date`).
 */
function makeCache(
  storages: StorageMemoryRepository = new StorageMemoryRepository(),
): StorageMetaCacheService {
  return new StorageMetaCacheService(storages, new DateService())
}

/**
 * The cache is process-global and keyed only by `filename`, and it stays that way
 * (`docs/DECISIONS.md` #5). What
 * sustains the decision is the key being server-random -- a premise held
 * by `storage-path.unit.spec.ts`.
 *
 * Here go the branches of the cache itself, and the `resolve` over the in-memory
 * repository: this suite does not start a database.
 */
describe('StorageMetaCacheService', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const meta = {
    originalName: 'nota.txt',
    mimetype: 'text/plain',
    location: 'local',
  } as const

  it('separates one key from another', () => {
    const cache = makeCache()
    cache.set('acme/aaa.txt', { ...meta })

    expect(cache.get('acme/aaa.txt')).toEqual(meta)
    // `undefined` is "not in the cache"; `null` is "queried, does not exist".
    expect(cache.get('outro/aaa.txt')).toBeUndefined()
  })

  it('stores the absence, so as not to re-query what does not exist', () => {
    const cache = makeCache()
    cache.set('sumiu.txt', null)

    expect(cache.get('sumiu.txt')).toBeNull()
  })

  it('forgets after the TTL', () => {
    const cache = makeCache()
    cache.set('acme/aaa.txt', { ...meta })

    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 6 * 60 * 1000 })

    expect(cache.get('acme/aaa.txt')).toBeUndefined()
  })

  it('invalidates only the requested key', () => {
    const cache = makeCache()
    cache.set('a.txt', { ...meta })
    cache.set('b.txt', { ...meta })

    cache.invalidate('a.txt')

    expect(cache.get('a.txt')).toBeUndefined()
    expect(cache.get('b.txt')).toEqual(meta)
  })
  // `resolve` answered `null` when the lookup failed, the same answer as "no
  // such file": the file route served without metadata and the signing hook
  // left the URL unsigned, with nothing but a log line.
  it('resolve rejects when the lookup fails', async () => {
    const cache = makeCache(new FailingStorageRepository())

    await expect(cache.resolve('a.png')).rejects.toThrow('mongo down')
  })

  it('resolve answers the live file and remembers it', async () => {
    const storages = new StorageMemoryRepository()
    const id = await storages.recordStored({
      filename: 'acme/nota.txt',
      mimetype: 'text/plain',
      originalName: 'nota.txt',
      size: 4,
      location: STORAGE_LOCATION.LOCAL,
      partSize: null,
      optimization: STORAGE_OPTIMIZATION.SKIPPED,
      owner: null,
    })
    const cache = makeCache(storages)

    expect(await cache.resolve('acme/nota.txt')).toEqual({
      _id: id,
      originalName: 'nota.txt',
      mimetype: 'text/plain',
      location: STORAGE_LOCATION.LOCAL,
    })
    await storages.delete(id)
    expect(cache.get('acme/nota.txt')).toMatchObject({ _id: id })
    expect(await cache.resolve('outro/nota.txt')).toBeNull()
  })

  it('does not go past the entry cap and evicts the oldest (F5-11)', () => {
    // The miss is also stored (`null`), so each name invented by whoever
    // asks for `/storage/*` without logging in became an entry forever.
    const cache = makeCache()
    for (let index = 0; index <= STORAGE_META_CACHE_MAX; index++) {
      cache.set(`acme/${index}.txt`, null)
    }

    expect(cache.size()).toBe(STORAGE_META_CACHE_MAX)
    expect(cache.get('acme/0.txt')).toBeUndefined()
    expect(cache.get(`acme/${STORAGE_META_CACHE_MAX}.txt`)).toBeNull()
  })
})
