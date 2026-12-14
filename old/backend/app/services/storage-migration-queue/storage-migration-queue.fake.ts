import { STORAGE_LOCATION } from '@lowcodejs/shared'

import type {
  ActiveJobInfo,
  CleanupJobPayload,
  MigrateJobPayload,
  StorageMigrationPlan,
} from './storage-migration-queue.contract'
import { StorageMigrationQueueContract } from './storage-migration-queue.contract'

/**
 * In-memory storage migration queue for unit specs (`domain.md` §10): no
 * BullMQ, no Redis, no file count. `plan()` answers `currentPlan`, which the
 * spec sets to the state under test; each job lands in `migrations` or
 * `cleanups`, and `activeJob` is what `getActiveJob` and the plan report.
 */
// shortcut: enqueuing does not turn the job active nor recount the plan; a
// spec that needs it sets `activeJob`/`currentPlan` itself.
export class StorageMigrationQueueFake extends StorageMigrationQueueContract {
  readonly migrations: MigrateJobPayload[] = []
  readonly cleanups: CleanupJobPayload[] = []
  activeJob: ActiveJobInfo | null = null
  currentPlan: StorageMigrationPlan = {
    current: STORAGE_LOCATION.LOCAL,
    previous: STORAGE_LOCATION.S3,
    ready: false,
    activeJob: null,
    counts: { local: 0, s3: 0, total: 0, onPrevious: 0, failed: 0 },
  }
  closed = false

  plan(): Promise<StorageMigrationPlan> {
    return Promise.resolve({ ...this.currentPlan, activeJob: this.activeJob })
  }

  enqueueMigration(payload: MigrateJobPayload): Promise<string> {
    this.migrations.push(payload)
    return Promise.resolve(`migrate-job-${this.migrations.length}`)
  }

  enqueueCleanup(payload: CleanupJobPayload): Promise<string> {
    this.cleanups.push(payload)
    return Promise.resolve(`cleanup-job-${this.cleanups.length}`)
  }

  getActiveJob(): Promise<ActiveJobInfo | null> {
    return Promise.resolve(this.activeJob)
  }

  close(): Promise<void> {
    this.closed = true
    return Promise.resolve()
  }
}
