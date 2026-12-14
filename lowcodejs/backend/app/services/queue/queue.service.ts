import { Queue } from 'bullmq'

import type { RedisContract } from '#services/redis/redis.contract'

/**
 * Base of the BullMQ queues. Each queue repeated the same lazy `getQueue()` +
 * `close()`, with its own `cachedQueue`; the lifecycle is the same, only the
 * queue name and `defaultJobOptions` change.
 *
 * Sibling of `QueueWorkerBase`: it is not a contract+impl pair, it is an abstract base
 * for the impls, and the contract of each queue lives in its own domain.
 *
 * It lives in a `.service.ts`, not in a `.base.ts`, because it imports `bullmq`: the
 * vendor type only exists in the adapter file (`backend.md` §5.3). The
 * same applies to `QueueWorkerBase`, `SocketNamespaceBase` and
 * `JobRoomNamespaceBase`.
 */
export abstract class QueueBase {
  private cachedQueue: Queue | null = null

  /** Queue name and `defaultJobOptions`; what changes from one queue to another. */
  protected abstract createQueue(): Queue

  /**
   * Single-attempt queue, with the last 50 jobs kept (completed and
   * failed). It is the default of every queue here except the storage optimization one,
   * which retries with backoff: reprocessing an import, batch or migration would create the
   * records again, and a failure there is a human decision.
   */
  protected singleAttemptQueue(name: string, redis: RedisContract): Queue {
    return new Queue(name, {
      connection: redis.createQueueConnection(),
      prefix: redis.queuePrefix(),
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: { count: 50 },
        removeOnFail: { count: 50 },
      },
    })
  }

  /** The payload of a job by id, or `null` if it does not exist (anymore). */
  protected async findJobData<T>(jobId: string): Promise<T | null> {
    const job = await this.getQueue().getJob(jobId)
    // eslint-disable-next-line @typescript-eslint/no-unsafe-return -- BullMQ types `data` as `any`; the payload was written by this queue `add` with the same `T`, and the worker checks it in the validator before processing
    return job?.data ?? null
  }

  /** A lazy queue: only opens a connection when something is actually enqueued. */
  protected getQueue(): Queue {
    if (this.cachedQueue) return this.cachedQueue
    this.cachedQueue = this.createQueue()
    return this.cachedQueue
  }

  /**
   * A readable and unique id per job: `<job>-<timestamp>-<sufixo aleatorio>`.
   *
   * **Separator `-`, never `:`.** BullMQ refuses a `jobId` with colons
   * (`Custom Id cannot contain :`, `Job.validateOptions`) because it builds the
   * Redis keys with that separator. With `:` **no** queue going through
   * here could enqueue: `add` blew up and the error went up as a 500 of the
   * calling use case.
   *
   * The instant comes from the caller's injected clock: this base has no
   * constructor dependencies of its own.
   */
  protected buildJobId(jobName: string, at: Date): string {
    const suffix = Math.random().toString(36).slice(2, 10)
    return `${jobName}-${at.getTime()}-${suffix}`
  }

  async close(): Promise<void> {
    if (!this.cachedQueue) return
    await this.cachedQueue.close()
    this.cachedQueue = null
  }
}
