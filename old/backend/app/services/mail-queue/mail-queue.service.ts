import { Queue } from 'bullmq'
import { Service } from 'fastify-decorators'

import { TenantScope } from '#core/tenant-scope'
import MailJobService from '#services/mail-job/mail-job.service'
import { QueueBase } from '#services/queue/queue.service'
import { RedisContract } from '#services/redis/redis.contract'
import SettingService from '#services/setting/setting.service'

import {
  MAIL_JOB,
  MAIL_QUEUE_NAME,
  MailQueueContract,
  type MailJobPayload,
} from './mail-queue.contract'

@Service()
export default class BullMQMailQueueService
  extends QueueBase
  implements MailQueueContract
{
  constructor(
    private readonly redis: RedisContract,
    private readonly setting: SettingService,
    private readonly jobs: MailJobService,
  ) {
    super()
  }

  protected createQueue(): Queue {
    return new Queue(MAIL_QUEUE_NAME, {
      connection: this.redis.createQueueConnection(),
      prefix: this.redis.queuePrefix(),
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 500 },
      },
    })
  }

  async enqueue(payload: MailJobPayload): Promise<string> {
    // Captures the plan here, not in each caller: the enqueue runs inside the
    // request (where the scope exists) and the worker runs later, outside it.
    //
    // The scope comes **after** the spread: with it before, a caller that passes
    // `workspace: undefined` explicitly would overwrite the capture and the job
    // would lose the plan without any symptom.
    return this.add({
      ...payload,
      workspace: TenantScope.currentWorkspaceScope(),
    })
  }

  async enqueueAccountEmail(
    payload: Omit<MailJobPayload, 'workspace'>,
  ): Promise<string> {
    // `null` (installation), not absent, when there is no environment: the Redis JSON
    // loses `undefined`, and the worker reads `null` as the installation.
    return this.add({
      ...payload,
      workspace: await this.setting.accountEmailPlane(),
    })
  }

  private async add(data: MailJobPayload): Promise<string> {
    // The id derives from the send: the same one enqueued twice is one job.
    const { jobId, stored } = this.jobs.build(data)
    const job = await this.getQueue().add(MAIL_JOB.SEND, stored, { jobId })
    return job.id ?? jobId
  }
}
