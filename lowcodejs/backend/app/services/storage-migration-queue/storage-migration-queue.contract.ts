import { STORAGE_LOCATION } from '@lowcodejs/shared'
import type { TStorageLocation } from '@lowcodejs/shared'

import type { WorkspaceScopeInput } from '#core/tenant-scope'
import { ValidatorRules, z } from '#core/validator'

export const STORAGE_MIGRATION_QUEUE_NAME = 'storage-migration'

export const STORAGE_MIGRATION_JOB = {
  MIGRATE: 'migrate',
  CLEANUP: 'cleanup',
} as const

export type StorageMigrationJobName =
  (typeof STORAGE_MIGRATION_JOB)[keyof typeof STORAGE_MIGRATION_JOB]

export type MigrateJobPayload = {
  readonly source_driver: TStorageLocation
  readonly target_driver: TStorageLocation
  readonly file_ids: ReadonlyArray<string>
  readonly concurrency: number
  /**
   * The environment that requested the migration, captured on enqueue. Decides from which Setting
   * the storage credentials come and to which room the progress goes.
   */
  readonly workspace?: WorkspaceScopeInput | null
}

export type CleanupJobPayload = {
  readonly driver_to_clear: TStorageLocation
  readonly file_ids: ReadonlyArray<string>
  readonly workspace?: WorkspaceScopeInput | null
}

/**
 * The payloads checked at the worker entry, one per job name
 * (`QueueWorker.payloadOf`, `backend.md` §4.12). `workspace` optional because of the job
 * stored before the enqueue captured the plan.
 */
export const MigrateJobProcessValidator = z.object({
  source_driver: z.enum(STORAGE_LOCATION),
  target_driver: z.enum(STORAGE_LOCATION),
  file_ids: z.array(z.string()),
  concurrency: z.number().int().min(1),
  workspace: ValidatorRules.jobWorkspace().optional(),
})

export type MigrateJobProcessPayload = Readonly<
  z.infer<typeof MigrateJobProcessValidator>
>

export const CleanupJobProcessValidator = z.object({
  driver_to_clear: z.enum(STORAGE_LOCATION),
  file_ids: z.array(z.string()),
  workspace: ValidatorRules.jobWorkspace().optional(),
})

export type CleanupJobProcessPayload = Readonly<
  z.infer<typeof CleanupJobProcessValidator>
>

export type ActiveJobInfo = {
  readonly id: string
  readonly name: StorageMigrationJobName
  readonly state:
    'waiting' | 'active' | 'delayed' | 'completed' | 'failed' | 'unknown'
  readonly progress: number
}

/**
 * The storage migration state, computed in a single place.
 *
 * `status`, `start` and `cleanup` derived "current driver => previous driver"
 * each in its own way, and the readiness for cleanup was written twice
 * with different rules: `status` required four conditions for `can_cleanup`,
 * `cleanup` checked two. One could read `can_cleanup: true` and get a 409.
 */
export type StorageMigrationPlan = {
  current: TStorageLocation
  previous: TStorageLocation
  /** No active job, there are files, nothing on the previous driver and no failure. */
  ready: boolean
  activeJob: ActiveJobInfo | null
  counts: {
    local: number
    s3: number
    total: number
    onPrevious: number
    failed: number
  }
}

/** What `start` and `cleanup` answer: the enqueued job and how many files. */
export type StorageMigrationEnqueued = {
  readonly job_id: string
  readonly queued_count: number
}

export abstract class StorageMigrationQueueContract {
  abstract plan(): Promise<StorageMigrationPlan>

  abstract enqueueMigration(payload: MigrateJobPayload): Promise<string>
  abstract enqueueCleanup(payload: CleanupJobPayload): Promise<string>
  abstract getActiveJob(): Promise<ActiveJobInfo | null>
  abstract close(): Promise<void>
}
