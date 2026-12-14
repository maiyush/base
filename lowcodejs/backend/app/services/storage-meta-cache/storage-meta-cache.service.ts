import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { DateContract } from '#services/date/date.contract'
import type { StorageMeta } from '#services/storage-config/storage-config.contract'
/** Short on purpose: covers the burst of requests for the same file. */
const META_TTL_MS = 5 * 60 * 1000

/**
 * Cache entry cap.
 *
 * The miss is also stored (`null`), and whoever asks for `/storage/*` does not need
 * to log in: each invented name became an entry, and the expired entry only left
 * when the same name was asked again. Above the cap the oldest leaves
 * (the `Map` keeps insertion order).
 */
export const STORAGE_META_CACHE_MAX = 10_000

type CacheEntry = {
  meta: StorageMeta | null
  expiresAt: number
}

/**
 * A short cache of the metadata of a served file — mimetype and original name —
 * so the hook that builds `Content-Disposition` does not go to the database on every requested
 * byte.
 *
 * It left `StorageConfigContract` because it is not configuration: it is **mutable
 * per-process state**, with TTL, invalidation and a `clear()` that only exists
 * for tests. While it lived together, every storage configuration consumer
 * — the two drivers included, which never touch it — saw the four methods.
 */
@Service()
export default class StorageMetaCacheService {
  constructor(
    private readonly storages: StorageRepository,
    private readonly date: DateContract,
  ) {}

  private readonly entries = new Map<string, CacheEntry>()

  /**
   * File metadata, from the cache or from the database — and populates the cache on a miss.
   *
   * The query belongs to Storage, and the cache exists precisely to wrap it:
   * `app/hooks/content-disposition` asks here instead of doing
   * the get/miss/query/set by hand.
   */
  async resolve(filename: string): Promise<StorageMeta | null> {
    const cached = this.get(filename)
    if (cached !== undefined) return cached

    // Searches the whole installation on purpose: the caller is the `onRequest`
    // of `/storage/*`, which also serves a public table file, with no
    // user to ask the plan from. What comes out of here is **metadata**
    // (`originalName`, `mimetype`, `location`), never bytes.
    //
    // What separates one customer from another is the key, which carries the
    // environment `storagePrefix` and a 16-random-byte name from the
    // server. That became true: until the `staticName` fix
    // (T11) and the extension one (T13) the key was choosable by the client, and the
    // argument did not hold up. See `docs/DECISIONS.md` #5, which ties this
    // decision to that randomness -- if some new path gives back to the
    // client the choice of the key, the cache needs to become scoped.
    const doc = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      this.storages.findActiveByFilename(filename),
    )

    let meta: StorageMeta | null = null
    if (doc !== null) {
      meta = {
        _id: String(doc._id),
        originalName: doc.originalName,
        mimetype: doc.mimetype,
        location: doc.location,
      }
    }

    this.set(filename, meta)
    return meta
  }

  /** `undefined` = not in cache; `null` = in cache as missing. */
  get(filename: string): StorageMeta | null | undefined {
    const entry = this.entries.get(filename)
    if (!entry) return undefined

    if (entry.expiresAt <= this.date.now().getTime()) {
      this.entries.delete(filename)
      return undefined
    }

    return entry.meta
  }

  set(filename: string, meta: StorageMeta | null): void {
    // Rewriting goes to the end of the queue, as a new entry.
    this.entries.delete(filename)
    if (this.entries.size >= STORAGE_META_CACHE_MAX) {
      const oldest = this.entries.keys().next()
      if (!oldest.done) this.entries.delete(oldest.value)
    }
    this.entries.set(filename, {
      meta,
      expiresAt: this.date.now().getTime() + META_TTL_MS,
    })
  }

  /** How many entries the cache holds now. */
  size(): number {
    return this.entries.size
  }

  invalidate(filename: string): void {
    this.entries.delete(filename)
  }

  clear(): void {
    this.entries.clear()
  }
}
