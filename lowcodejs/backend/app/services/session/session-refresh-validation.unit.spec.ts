import fastifyJwt from '@fastify/jwt'
import { JWT_TYPE, ROLE } from '@lowcodejs/shared'
import type { JWTPayload } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'
import { UserRepository } from '#repositories/user/user.repository'
import CookieService from '#services/cookie/cookie.service'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import { RedisContract } from '#services/redis/redis.contract'
import SessionService from '#services/session/session.service'
import { provide } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'

/**
 * The refresh validation that `accounts`, `switch-account`, `sign-out` and
 * `refresh-token` each wrote by hand (type, `sub` and session generation)
 * now lives in `SessionService`. The spec pins the same rule the four
 * copies applied.
 */
function service(): SessionService {
  return configureServiceTest({
    service: SessionService,
    mocks: [
      provide(RedisContract, {}),
      provide(UserRepository, {}),
      provide(CookieService, {}),
      // `@fastify/jwt` signs and verifies by the real clock; the service one
      // stays at the same instant so as not to diverge from it.
      provide(DateContract, new DateFake(new Date())),
    ],
  })
}

const refresh: JWTPayload = {
  sub: 'conta-1',
  email: 'a@b.com',
  role: ROLE.REGISTERED,
  type: JWT_TYPE.REFRESH,
}

/**
 * `verifyRefreshToken` with the real request and the real `@fastify/jwt`: the
 * token is signed by the instance itself, or is junk when `payload` is
 * `null`.
 */
async function verify(
  payload: JWTPayload | null,
  expectedSub?: string,
): Promise<JWTPayload | null> {
  let result: JWTPayload | null = null
  await inRequest(
    {},
    async (request) => {
      let token = 'nao-e-um-jwt'
      if (payload) token = request.server.jwt.sign(payload)
      result = await service().verifyRefreshToken(request, token, expectedSub)
    },
    async (app) => {
      await app.register(fastifyJwt, { secret: 'segredo-do-spec' })
    },
  )
  return result
}

describe('SessionService.verifyRefreshToken', () => {
  it('returns the payload of the valid refresh', async () => {
    expect(await verify(refresh, 'conta-1')).toMatchObject(refresh)
  })

  it('refuses a token that does not verify', async () => {
    expect(await verify(null)).toBeNull()
  })

  it('refuses an access token in place of the refresh', async () => {
    const access = { ...refresh, type: JWT_TYPE.ACCESS }
    expect(await verify(access, 'conta-1')).toBeNull()
  })

  it('refuses a refresh of another account', async () => {
    expect(await verify(refresh, 'conta-2')).toBeNull()
  })

  it('without an expected account, does not compare the sub', async () => {
    expect(await verify(refresh)).toMatchObject(refresh)
  })
})

describe('SessionService.isCurrentGeneration', () => {
  it('a token without a generation (issued before the field) counts as 0', () => {
    expect(service().isCurrentGeneration({ sessionVersion: 0 }, {})).toBe(true)
    expect(service().isCurrentGeneration({ sessionVersion: 1 }, {})).toBe(false)
  })

  it('a different generation does not count', () => {
    expect(
      service().isCurrentGeneration(
        { sessionVersion: 2 },
        { sessionVersion: 1 },
      ),
    ).toBe(false)
  })
})

describe('SessionService.createTokens', () => {
  it("carries the account's language in the access claims", async () => {
    let claims: JWTPayload | null = null
    await inRequest(
      {},
      async (request, reply) => {
        const user = UserFactory.makeUser({ locale: 'es' })
        const { accessToken } = await service().createTokens(user, reply)
        claims = request.server.jwt.verify<JWTPayload>(accessToken)
      },
      async (app) => {
        await app.register(fastifyJwt, { secret: 'segredo-do-spec' })
      },
    )
    expect(claims).toMatchObject({ type: JWT_TYPE.ACCESS, locale: 'es' })
  })
})
