import { Service } from 'fastify-decorators'

import { RedisContract } from '#services/redis/redis.contract'

import type { JobProgress } from './generate-test-data.types'
import { GenerationJobRegistryContract } from './generation-job-registry.contract'

/** One hour: the job finishes in seconds; the TTL only prevents it from lingering forever. */
const TTL_SECONDS = 60 * 60

const STATUSES: ReadonlyArray<JobProgress['status']> = [
  'pending',
  'processing',
  'completed',
  'failed',
]

@Service()
export default class GenerationJobRegistryService implements GenerationJobRegistryContract {
  constructor(private readonly redis: RedisContract) {}

  /** The JSON read from Redis, checked field by field before becoming `JobProgress`. */
  private toJobProgress(value: unknown): JobProgress | undefined {
    if (!value || typeof value !== 'object') return undefined
    if (!('status' in value) || !('processed' in value)) return undefined
    if (!('total' in value) || !('owner' in value)) return undefined

    const status = STATUSES.find((item) => item === value.status)
    if (!status) return undefined
    if (typeof value.processed !== 'number') return undefined
    if (typeof value.total !== 'number') return undefined
    if (typeof value.owner !== 'string') return undefined

    let error: string | null = null
    if ('error' in value && typeof value.error === 'string') error = value.error
    let workspace: string | null = null
    if ('workspace' in value && typeof value.workspace === 'string') {
      workspace = value.workspace
    }

    return {
      status,
      processed: value.processed,
      total: value.total,
      error,
      owner: value.owner,
      workspace,
    }
  }

  private key(jobId: string): string {
    return `generate-test-data:job:${jobId}`
  }

  async setJob(jobId: string, data: JobProgress): Promise<void> {
    await this.redis
      .connection()
      .set(this.key(jobId), JSON.stringify(data), 'EX', TTL_SECONDS)
  }

  async getJob(jobId: string): Promise<JobProgress | undefined> {
    const raw = await this.redis.connection().get(this.key(jobId))
    if (!raw) return undefined
    return this.toJobProgress(JSON.parse(raw))
  }

  async updateProgress(
    jobId: string,
    processed: number,
    status: JobProgress['status'] = 'processing',
  ): Promise<void> {
    const job = await this.getJob(jobId)
    if (!job) return
    await this.setJob(jobId, { ...job, processed, status })
  }

  async completeJob(jobId: string): Promise<void> {
    const job = await this.getJob(jobId)
    if (!job) return
    await this.setJob(jobId, {
      ...job,
      processed: job.total,
      status: 'completed',
    })
  }

  async failJob(jobId: string, error: string): Promise<void> {
    const job = await this.getJob(jobId)
    if (!job) return
    await this.setJob(jobId, { ...job, status: 'failed', error })
  }
}
