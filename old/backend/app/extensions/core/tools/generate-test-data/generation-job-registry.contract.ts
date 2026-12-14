import type { JobProgress } from './generate-test-data.types'

/**
 * Progress of the generation jobs. It lives in Redis with a TTL, and not in a process
 * `Map`: the `Map` never forgot a job, was not seen by another replica (the
 * polling fell on another one and answered 404) and did not keep whose job it was, so
 * anyone with the capability read the progress of any `jobId`.
 */
export abstract class GenerationJobRegistryContract {
  abstract setJob(jobId: string, data: JobProgress): Promise<void>
  abstract getJob(jobId: string): Promise<JobProgress | undefined>
  abstract updateProgress(
    jobId: string,
    processed: number,
    status?: JobProgress['status'],
  ): Promise<void>
  abstract completeJob(jobId: string): Promise<void>
  abstract failJob(jobId: string, error: string): Promise<void>
}
