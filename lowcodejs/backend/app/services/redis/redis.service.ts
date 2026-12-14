import { Service } from 'fastify-decorators'
import Redis, { type RedisOptions } from 'ioredis'

import { logger } from '#core/logger'
import { Env } from '#start/env'

import { RedisContract } from './redis.contract'

// Project and environment in every key, so another project or another
// environment on the same Redis never reads or overwrites these keys
// (`backend.md` §5.7 item 15). `REDIS_KEY_PREFIX` replaces it, for one test
// worker per namespace (`tooling.md` §10.6).
const NAMESPACE = Env.REDIS_KEY_PREFIX ?? `lowcodejs:${Env.NODE_ENV}`

@Service()
export default class IoredisService implements RedisContract {
  private shared: Redis | null = null

  connection(): Redis {
    if (this.shared) return this.shared

    this.shared = new Redis(Env.REDIS_URL, { keyPrefix: `${NAMESPACE}:` })
    this.shared.on('error', (error) => {
      logger.error({ err: error }, 'Redis connection error:')
    })

    return this.shared
  }

  queuePrefix(): string {
    return `${NAMESPACE}:bull`
  }

  createQueueConnection(extra: RedisOptions = {}): Redis {
    const connection = new Redis(Env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      ...extra,
    })

    connection.on('error', (error) => {
      logger.error({ err: error }, 'Redis (BullMQ) connection error:')
    })

    return connection
  }

  async close(): Promise<void> {
    if (!this.shared) return
    const shared = this.shared
    this.shared = null
    await shared.quit()
  }
}
