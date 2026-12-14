import { JWT_TYPE, ROLE } from '@lowcodejs/shared'
import type { JWTPayload } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { UserRepository } from '#repositories/user/user.repository'
import CookieService from '#services/cookie/cookie.service'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import { RedisContract } from '#services/redis/redis.contract'
import SessionService from '#services/session/session.service'
import { provide } from '#tests/di-fixtures'
import { itemAt } from '#tests/item-fixtures'

/**
 * The refresh cookie is per **origin**, not per tab. Two tabs with an expired access
 * token renew at the same time and present the same refresh: without the
 * grace window the second presentation was read as theft, the family fell and
 * both tabs logged out -- in a flow where nobody did anything wrong.
 */
describe('SessionService.consumeRefreshToken', () => {
  const store = new Map<string, string>()
  // Frozen clock (`domain.md` §10): the instant of the first use and that of the
  // second presentation come from the same `DateContract`.
  const NOW = new Date('2026-01-15T12:00:00.000Z')

  const redis = {
    connection: (): {
      set: (
        key: string,
        value: string,
        ...rest: Array<unknown>
      ) => Promise<string | null>
      get: (key: string) => Promise<string | null>
    } => ({
      set: async (key, value, ...rest): Promise<string | null> => {
        // Only the `NX` mode is used here, and it is what the test needs to reproduce.
        if (rest.includes('NX') && store.has(key)) return null
        store.set(key, value)
        return 'OK'
      },
      get: async (key) => store.get(key) ?? null,
    }),
  }

  /** The service comes out of the container, with the dependencies swapped by token. */
  function service(): SessionService {
    return configureServiceTest({
      service: SessionService,
      mocks: [
        provide(RedisContract, redis),
        // The refresh grace does not read the user.
        provide(UserRepository, {}),
        provide(CookieService, {}),
        provide(DateContract, new DateFake(NOW)),
      ],
    })
  }

  function payload(jti: string | undefined): JWTPayload {
    return {
      sub: 'conta-1',
      email: 'conta@exemplo.com',
      role: ROLE.REGISTERED,
      type: JWT_TYPE.REFRESH,
      jti,
    }
  }

  beforeEach(() => {
    store.clear()
    vi.useRealTimers()
  })

  it('accepts the first presentation', async () => {
    expect(await service().consumeRefreshToken(payload('a'))).toBe(true)
  })

  it('accepts the immediate second presentation: it is the race between tabs', async () => {
    const session = service()

    expect(await session.consumeRefreshToken(payload('a'))).toBe(true)
    expect(await session.consumeRefreshToken(payload('a'))).toBe(true)
  })

  it('refuses the late presentation: it is a cookie copy', async () => {
    const session = service()

    expect(await session.consumeRefreshToken(payload('a'))).toBe(true)

    // The first use stays recorded with the instant; aging the record is the
    // same as waiting for the window to pass, without the test sleeping.
    const key = itemAt([...store.keys()], 0)
    store.set(key, String(NOW.getTime() - 60_000))

    expect(await session.consumeRefreshToken(payload('a'))).toBe(false)
  })

  it('accepts a refresh issued before the jti', async () => {
    // Without `jti` there is nothing to compare, and refusing would bring down every session open
    // at the time of the deploy.
    expect(await service().consumeRefreshToken(payload(undefined))).toBe(true)
  })
})
