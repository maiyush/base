import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import JobResultService from '#services/job-result/job-result.service'
import { RedisContract } from '#services/redis/redis.contract'
import { provide } from '#tests/di-fixtures'

/**
 * The final event of the jobs lived in a `Map` of each socket: with two
 * API replicas, the tab that reconnected on the other one never got the outcome.
 */

// The Redis shared by the "two replicas": a map with the TTL noted.
const shared = new Map<string, { value: string; ttl: number }>()
const fakeRedis = {
  connection: (): object => ({
    set: async (
      key: string,
      value: string,
      _px: string,
      ttl: number,
    ): Promise<string> => {
      shared.set(key, { value, ttl })
      return 'OK'
    },
    get: async (key: string): Promise<string | null> =>
      shared.get(key)?.value ?? null,
  }),
}

function replica(): JobResultService {
  return configureServiceTest({
    service: JobResultService,
    mocks: [provide(RedisContract, fakeRedis)],
  })
}

describe('job-result: final event in Redis', () => {
  it('what one replica stores, the other reads', async () => {
    await replica().save(
      '/csv-import',
      'j1',
      { kind: 'completed', event: { job_id: 'j1', imported: 3 } },
      60_000,
    )

    expect(await replica().read('/csv-import', 'j1')).toEqual({
      kind: 'completed',
      event: { job_id: 'j1', imported: 3 },
    })
    expect(shared.get('job-result:/csv-import:j1')?.ttl).toBe(60_000)
  })

  it('namespace separates the jobs, and a value outside the shape becomes null', async () => {
    expect(await replica().read('/file-import', 'j1')).toBeNull()

    shared.set('job-result:/csv-import:torto', {
      value: JSON.stringify({ kind: 'outro', event: {} }),
      ttl: 1,
    })
    expect(await replica().read('/csv-import', 'torto')).toBeNull()
  })
})
