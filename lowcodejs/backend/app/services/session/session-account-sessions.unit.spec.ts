import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserRepository } from '#repositories/user/user.repository'
import CookieService from '#services/cookie/cookie.service'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import { RedisContract } from '#services/redis/redis.contract'
import { MAX_AUTH_ACCOUNTS } from '#services/session/session.service'
import SessionService from '#services/session/session.service'
import { provide } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'

/**
 * F1-18: the inactive accounts map comes from a cookie the client writes, and
 * each entry becomes a JWT verification and a query in `/accounts`. The
 * legitimate browser keeps at most `MAX_AUTH_ACCOUNTS` accounts.
 */
function service(raw: string): SessionService {
  return configureServiceTest({
    service: SessionService,
    mocks: [
      provide(RedisContract, {}),
      provide(UserRepository, {}),
      provide(CookieService, { read: (): string => raw }),
      provide(DateContract, new DateFake(new Date())),
    ],
  })
}

async function read(map: Record<string, string>): Promise<string[]> {
  let ids: string[] = []
  await inRequest({}, (request) => {
    const raw = encodeURIComponent(JSON.stringify(map))
    ids = Object.keys(service(raw).readAccountSessions(request))
  })
  return ids
}

describe('SessionService.readAccountSessions', () => {
  it('reads at most MAX_AUTH_ACCOUNTS cookie entries', async () => {
    const map: Record<string, string> = {}
    for (let index = 0; index < 50; index++) map[`conta-${index}`] = 'token'

    expect(await read(map)).toHaveLength(MAX_AUTH_ACCOUNTS)
  })

  it('keeps the entries of the legitimate browser', async () => {
    expect(await read({ 'conta-1': 'token' })).toEqual(['conta-1'])
  })
})
