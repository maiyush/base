import { Service } from 'fastify-decorators'

import { ModelCast } from '#repositories/shared/model-cast'
import { RedisContract } from '#services/redis/redis.contract'

import type { FinalJobEvent } from './job-result.contract'
import { JobResultContract } from './job-result.contract'

const KEY_PREFIX = 'job-result'

@Service()
export default class JobResultService implements JobResultContract {
  constructor(private readonly redis: RedisContract) {}

  private key(namespace: string, jobId: string): string {
    return KEY_PREFIX.concat(':', namespace, ':', jobId)
  }

  async save(
    namespace: string,
    jobId: string,
    result: FinalJobEvent,
    ttlMs: number,
  ): Promise<void> {
    await this.redis
      .connection()
      .set(this.key(namespace, jobId), JSON.stringify(result), 'PX', ttlMs)
  }

  async read(namespace: string, jobId: string): Promise<FinalJobEvent | null> {
    const raw = await this.redis.connection().get(this.key(namespace, jobId))
    if (!raw) return null

    // The text is what `save` wrote, but Redis is shared: check the
    // shape before delivering.
    const parsed: unknown = JSON.parse(raw)
    if (
      !ModelCast.isPlainObject(parsed) ||
      !ModelCast.isPlainObject(parsed.event)
    )
      return null
    if (parsed.kind === 'completed')
      return { kind: 'completed', event: parsed.event }
    if (parsed.kind === 'error') return { kind: 'error', event: parsed.event }
    return null
  }
}
