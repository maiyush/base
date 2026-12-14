import { STORAGE_LOCATION, STORAGE_MIGRATION_STATUS } from '@lowcodejs/shared'
import type { TStorageLocation } from '@lowcodejs/shared'
import type { Queue } from 'bullmq'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import { StorageRepository } from '#repositories/storage/storage.repository'
import { QueueBase } from '#services/queue/queue.service'
import { RedisContract } from '#services/redis/redis.contract'
import { StorageConfigContract } from '#services/storage-config/storage-config.contract'

import {
  STORAGE_MIGRATION_JOB,
  STORAGE_MIGRATION_QUEUE_NAME,
  StorageMigrationQueueContract,
  type ActiveJobInfo,
  type CleanupJobPayload,
  type MigrateJobPayload,
  type StorageMigrationJobName,
  type StorageMigrationPlan,
} from './storage-migration-queue.contract'

@Service()
export default class BullMQStorageMigrationQueueService
  extends QueueBase
  implements StorageMigrationQueueContract
{
  constructor(
    private readonly redis: RedisContract,
    private readonly storageConfig: StorageConfigContract,
    private readonly storages: StorageRepository,
  ) {
    super()
  }

  async plan(): Promise<StorageMigrationPlan> {
    const [local, s3, failed, activeJob, current] = await Promise.all([
      this.storages.countAtLocation(STORAGE_LOCATION.LOCAL),
      this.storages.countAtLocation(STORAGE_LOCATION.S3),
      this.storages.countByMigrationStatus(STORAGE_MIGRATION_STATUS.FAILED),
      this.getActiveJob(),
      this.storageConfig.driver(),
    ])

    let previous: TStorageLocation = STORAGE_LOCATION.LOCAL
    if (current === STORAGE_LOCATION.LOCAL) previous = STORAGE_LOCATION.S3

    const migrated = await this.storages.countMigratedTo(current)

    const total = local + s3
    let onPrevious = s3
    if (previous === STORAGE_LOCATION.LOCAL) onPrevious = local

    return {
      current,
      previous,
      // Without a driver switch there is nothing to clean: with the previous driver empty
      // and no file on the current one coming from there, `ready` allowed the cleanup of
      // a migration that never happened. Requires a file on the current
      // driver that already went through the worker.
      ready:
        activeJob === null && migrated > 0 && onPrevious === 0 && failed === 0,
      activeJob,
      counts: { local, s3, total, onPrevious, failed },
    }
  }

  protected createQueue(): Queue {
    // A single attempt: the retries are per file, inside the worker.
    return this.singleAttemptQueue(STORAGE_MIGRATION_QUEUE_NAME, this.redis)
  }

  async enqueueMigration(payload: MigrateJobPayload): Promise<string> {
    return this.enqueueScoped(STORAGE_MIGRATION_JOB.MIGRATE, payload)
  }

  async enqueueCleanup(payload: CleanupJobPayload): Promise<string> {
    return this.enqueueScoped(STORAGE_MIGRATION_JOB.CLEANUP, payload)
  }

  /**
   * Same reason as the email: the enqueue runs in the request, the worker runs later.
   * The scope comes after the spread so the caller cannot erase it.
   */
  private async enqueueScoped(
    name: StorageMigrationJobName,
    payload: MigrateJobPayload | CleanupJobPayload,
  ): Promise<string> {
    // One id per kind and environment, not a timestamp: BullMQ's `add` ignores an id
    // that already exists, so two simultaneous starts enqueue a single job (`backend.md`
    // §4.11, #242). The jobs it keeps after finishing would block the next run, so a
    // finished one with this id leaves first.
    const jobId = this.migrationJobId(name)
    const previous = await this.getQueue().getJob(jobId)
    if (
      previous &&
      ((await previous.isCompleted()) || (await previous.isFailed()))
    )
      await previous.remove()
    const job = await this.getQueue().add(
      name,
      { ...payload, workspace: TenantScope.currentWorkspaceScope() },
      { jobId },
    )
    return job.id ?? jobId
  }

  /** `-` as the separator: BullMQ refuses `:` in a `jobId` (see `buildJobId`). */
  private migrationJobId(name: StorageMigrationJobName): string {
    const scope = TenantScope.currentWorkspaceScope()
    if (!scope) return `${name}-installation`
    return `${name}-${scope._id}`
  }

  async getActiveJob(): Promise<ActiveJobInfo | null> {
    const queue = this.getQueue()
    const jobs = await queue.getJobs(['active', 'waiting', 'delayed'])

    // The queue is a single one for the whole installation, and `getJobs` returns everything.
    // Without this filter, `GET /storage/migration/status` of one environment
    // reported the job of another — and locked the start migration button because
    // of someone else's job. The scope is in `job.data.workspace`, which the
    // `enqueue*` writes after the spread precisely so it cannot be erased.
    const scope = TenantScope.currentWorkspaceScope()
    const mine = jobs.filter(function (candidate) {
      const data: unknown = candidate.data
      if (typeof data !== 'object' || data === null) return false
      if (!('workspace' in data)) return false
      const workspace = data.workspace
      if (!scope) return workspace === null || workspace === undefined
      if (typeof workspace !== 'object' || workspace === null) return false
      return '_id' in workspace && workspace._id === scope._id
    })

    const [job] = mine
    if (!job) return null
    // BullMQ getState() returns a wider union (waiting-children,
    // prioritized) than ActiveJobInfo['state']; narrows by checking.
    const rawState = await job.getState()
    let state: ActiveJobInfo['state'] = 'unknown'
    if (
      rawState === 'waiting' ||
      rawState === 'active' ||
      rawState === 'delayed' ||
      rawState === 'completed' ||
      rawState === 'failed'
    ) {
      state = rawState
    }
    let name: ActiveJobInfo['name'] = 'migrate'
    if (job.name === 'cleanup') name = 'cleanup'
    let progress = 0
    if (typeof job.progress === 'number') progress = job.progress
    return {
      id: job.id ?? '',
      name,
      state,
      progress,
    }
  }
}
