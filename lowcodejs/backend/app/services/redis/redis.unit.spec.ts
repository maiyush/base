import { afterEach, describe, expect, it, vi } from 'vitest'

import type { RedisContract } from '#services/redis/redis.contract'
import IoredisService from '#services/redis/redis.service'
import { fromContainer } from '#tests/di-fixtures'

const redis = fromContainer<RedisContract>(IoredisService)

/**
 * Two installations (or two environments) can share one Redis: every key carries
 * the project and the environment (`backend.md` §5.7 item 15).
 */
describe('redis namespace', () => {
  it('the shared connection prefixes every key with project and environment', async () => {
    const service = redis()
    const connection = service.connection()
    try {
      expect(connection.options.keyPrefix).toBe('lowcodejs:test:')
    } finally {
      await service.close()
    }
  })

  it('the BullMQ prefix carries project and environment too', () => {
    expect(redis().queuePrefix()).toBe('lowcodejs:test:bull')
  })

  // Parallel test workers share one Redis; each one gets its own namespace, so a
  // worker never reads nor deletes another one's quota (`tooling.md` §10.6).
  describe('with REDIS_KEY_PREFIX', () => {
    afterEach(() => {
      vi.unstubAllEnvs()
      vi.resetModules()
    })

    it('uses the given namespace for the connection and the queues', async () => {
      vi.resetModules()
      vi.stubEnv('REDIS_KEY_PREFIX', 'lowcodejs:test:w3')
      const { default: Service } = await import('#services/redis/redis.service')
      const { fromContainer: fresh } = await import('#tests/di-fixtures')
      const service = fresh<RedisContract>(Service)()
      const connection = service.connection()
      try {
        expect(connection.options.keyPrefix).toBe('lowcodejs:test:w3:')
        expect(service.queuePrefix()).toBe('lowcodejs:test:w3:bull')
      } finally {
        await service.close()
      }
    })
  })
})
