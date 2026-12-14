import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { DateContract } from '#services/date/date.contract'
import { StorageContract } from '#services/storage/storage.contract'
import StorageReferenceService from '#services/storage-reference/storage-reference.service'

/** What the sweep of a plan found and did. */
export type StoragePruneReport = {
  /** `PENDING` older than the deadline. */
  readonly found: number
  /** Aborted at the target and with the record deleted (zero in `dryRun`). */
  readonly pruned: number
  /** The target refused the abort: the record stays for the next round. */
  readonly failed: number
}

export type StoragePruneOptions = {
  /** Minimum age, in hours, of a `PENDING` that counts as abandoned. */
  readonly olderThanHours: number
  /** Only counts; does not abort nor delete anything. */
  readonly dryRun: boolean
}

/**
 * Abandoned upload (`backend.md` §5.4): the record is born `PENDING` in
 * `create` and only `complete` promotes it. Whoever closes the tab in the middle leaves the
 * record and, on S3, an open multipart the bucket charges for until someone
 * aborts it. The sweep runs on the current plan (the driver and the bucket come from its
 * Setting); the `storages:prune` command calls it on the installation and on each
 * environment.
 */
@Service()
export default class StoragePruneService {
  constructor(
    private readonly storage: StorageContract,
    private readonly storages: StorageRepository,
    private readonly date: DateContract,
    private readonly references: StorageReferenceService,
  ) {}

  async prune(options: StoragePruneOptions): Promise<StoragePruneReport> {
    const cutoff = this.date.minutesAgo(options.olderThanHours * 60)
    const abandoned = await this.storages.listPendingCreatedBefore(cutoff)

    if (options.dryRun) {
      return { found: abandoned.length, pruned: 0, failed: 0 }
    }

    let pruned = 0
    let failed = 0
    for (const document of abandoned) {
      try {
        // The driver the upload was opened on, not the current one: a
        // migration in between would abort on the wrong bucket. Without an
        // `uploadId` (single PUT) the abort deletes whatever object was sent.
        await this.storage.forDriver(document.location).abortMultipartUpload({
          filename: document.filename,
          uploadId: document.uploadId,
        })
      } catch (error) {
        // Keeping the record keeps the pointer to the open multipart: the
        // next run retries it instead of leaving bytes the bucket bills for.
        logger.error(
          { err: error, storageId: document._id },
          '[storages > prune][abort]',
        )
        failed += 1
        continue
      }

      // Still `PENDING`: a `complete` that won the race keeps its file.
      if (await this.storages.deletePending(document._id)) pruned += 1
    }

    return { found: abandoned.length, pruned, failed }
  }

  /**
   * Files a row purge left without their row (`orphanedAt`): the object goes
   * only if no row of the plan cites it now (a row or table clone copies the
   * file id). A file some row still cites loses the mark and stays. Same
   * `olderThanHours` grace as the pending sweep, so a clone in flight is seen.
   * `found` counts the stamped files; `pruned`, the ones deleted.
   */
  async pruneOrphans(
    options: StoragePruneOptions,
  ): Promise<StoragePruneReport> {
    const cutoff = this.date.minutesAgo(options.olderThanHours * 60)
    const orphans = await this.storages.listOrphanedBefore(cutoff)

    if (options.dryRun) return { found: orphans.length, pruned: 0, failed: 0 }

    let pruned = 0
    let failed = 0
    for (const document of orphans) {
      if (await this.references.isReferencedByRow(document._id)) {
        await this.storages.clearOrphaned(document._id)
        continue
      }

      try {
        // Binary first: if the driver fails, the record keeps the pointer and
        // the next run retries.
        await this.storage
          .forDriver(document.location)
          .delete(document.filename)
      } catch (error) {
        logger.error(
          { err: error, storageId: document._id },
          '[storages > prune][orphan]',
        )
        failed += 1
        continue
      }

      await this.storages.delete(document._id)
      pruned += 1
    }

    return { found: orphans.length, pruned, failed }
  }
}
