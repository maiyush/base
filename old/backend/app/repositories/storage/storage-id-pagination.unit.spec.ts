import { STORAGE_LOCATION } from '@lowcodejs/shared'
import type { Document } from 'mongodb'
import { describe, expect, it, vi } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { itemAt } from '#tests/item-fixtures'

import StorageMongoRepository from './storage.mongo.repository'

/**
 * The storage migration scans the whole collection in pages of 500 to
 * build the job file list (`idsAtLocation` and
 * `idsWithFailedMigration`, used by `start` and `cleanup`). The
 * scans asked for `skip`/`limit` **without `sort`**, and the server promises no
 * order at all in that case: `skip` without `sort` "omits arbitrary documents"
 * (https://www.mongodb.com/docs/drivers/node/current/crud/query/specify-documents-to-return/).
 *
 * The double below is the server **honoring** that contract: without `sort` it
 * returns each query in its own order; with `sort` it always returns the same one.
 * The permutation is fixed, not random, so the spec does not depend on luck —
 * swapping two neighbors at the page boundary is enough for one file to never be
 * migrated and another to be migrated twice.
 */

/** Two full pages plus a remainder: forces the third query. */
const TOTAL = 1100
const PAGE_SIZE = 500

const ids = Array.from({ length: TOTAL }, (_, index) => {
  return `file-${String(index).padStart(4, '0')}`
})

/** The driver collection, honoring the order contract. */
class UnorderedStorageCollection {
  private calls = 0

  find(
    _filter: Document,
    options: { sort?: Document; skip?: number; limit?: number } = {},
  ): { toArray: () => Promise<Document[]> } {
    const ordered = this.order(options.sort)
    const skip = options.skip ?? 0
    const limit = options.limit ?? ordered.length
    const page = ordered.slice(skip, skip + limit)

    return {
      toArray: async () => page.map((_id) => ({ _id })),
    }
  }

  /**
   * With `sort`, the index order. Without `sort`, an order that changes on every
   * query — here, swapping two neighbors exactly at the boundary of the
   * first page, from the second call on.
   */
  private order(sort?: Document): string[] {
    this.calls += 1
    if (sort) return ids
    if (this.calls === 1) return ids

    const shuffled = [...ids]
    const left = PAGE_SIZE - 1
    shuffled[left] = itemAt(ids, PAGE_SIZE)
    shuffled[PAGE_SIZE] = itemAt(ids, left)
    return shuffled
  }
}

const collection = new UnorderedStorageCollection()

// The installation database, replaced by the double: the repository reads the collection
// through it, and this suite does not start Mongo. `vi.mock` is hoisted to the top of the
// file; the collection is only read on the call, when it already exists.
vi.mock('#repositories/shared/database', () => ({
  Database: {
    systemDb: (): { collection: () => UnorderedStorageCollection } => ({
      collection: (): UnorderedStorageCollection => collection,
    }),
  },
}))

describe('Storage migration pagination', () => {
  it('collects each file once, in sorted pages', async () => {
    const repository = new StorageMongoRepository()

    // The routes sweep inside the request's plan; here no plan filters.
    const queued = await TenantScope.runUnfilteredAcrossWorkspaces(() =>
      repository.idsAtLocation(STORAGE_LOCATION.LOCAL),
    )

    expect(new Set(queued).size).toBe(TOTAL)
    expect(queued).toHaveLength(TOTAL)
  })
})
