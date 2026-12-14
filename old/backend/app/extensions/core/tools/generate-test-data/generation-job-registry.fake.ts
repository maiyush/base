import type { JobProgress } from './generate-test-data.types'
import { GenerationJobRegistryContract } from './generation-job-registry.contract'

/**
 * The job progress in memory, for unit specs (`domain.md` §10): no Redis, no
 * TTL. `jobs` holds what the Redis key would, so a spec reads the progress the
 * generation recorded; an update to an unknown job is dropped, like the real
 * one after the key expired.
 */
export class GenerationJobRegistryFake extends GenerationJobRegistryContract {
  readonly jobs = new Map<string, JobProgress>()

  setJob(jobId: string, data: JobProgress): Promise<void> {
    this.jobs.set(jobId, { ...data })
    return Promise.resolve()
  }

  getJob(jobId: string): Promise<JobProgress | undefined> {
    const job = this.jobs.get(jobId)
    if (!job) return Promise.resolve(undefined)
    return Promise.resolve({ ...job })
  }

  updateProgress(
    jobId: string,
    processed: number,
    status: JobProgress['status'] = 'processing',
  ): Promise<void> {
    return this.patch(jobId, { processed, status })
  }

  completeJob(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId)
    if (!job) return Promise.resolve()
    return this.patch(jobId, { status: 'completed', processed: job.total })
  }

  failJob(jobId: string, error: string): Promise<void> {
    return this.patch(jobId, { status: 'failed', error })
  }

  private patch(jobId: string, changes: Partial<JobProgress>): Promise<void> {
    const job = this.jobs.get(jobId)
    if (job) this.jobs.set(jobId, { ...job, ...changes })
    return Promise.resolve()
  }
}
