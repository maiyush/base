import type { JWTPayload, User } from '@lowcodejs/shared'
import type { FastifyRequest } from 'fastify'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import SessionService from '#services/session/session.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { provide } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'

const USER_ID = '507f1f77bcf86cd799439011'

function claims(sub: string): JWTPayload {
  return { sub, email: 'ana@exemplo.com', role: 'MASTER', type: 'ACCESS' }
}

function middleware(decoded: JWTPayload): AuthenticationMiddleware {
  return configureServiceTest({
    service: AuthenticationMiddleware,
    mocks: [
      provide(SessionService, {
        getRequestCookie: (): string => 'token',
        verifyToken: (): Promise<JWTPayload> => Promise.resolve(decoded),
        currentSessionUser: (): Promise<Pick<User, '_id'>> =>
          Promise.resolve({ _id: USER_ID }),
      }),
      provide(UserGroupAuthorityService, {}),
    ],
  })
}

async function run(decoded: JWTPayload): Promise<{
  actor: FastifyRequest['actor']
  locale: FastifyRequest['locale']
  status: number | null
}> {
  let actor: FastifyRequest['actor'] = null
  let locale: FastifyRequest['locale'] = 'pt-BR'
  const { sent } = await inRequest({}, async (request) => {
    request.locale = 'es'
    request.actor = null
    request.workspace = null
    await middleware(decoded).handle()(request)
    actor = request.actor
    locale = request.locale
  })
  return { actor, locale, status: sent.status }
}

describe('AuthenticationMiddleware', () => {
  it("the account's language in the claim prevails over Accept-Language", async () => {
    const { actor, locale } = await run({ ...claims(USER_ID), locale: 'en' })

    expect(actor?.locale).toBe('en')
    expect(locale).toBe('en')
  })

  it('a token issued before the claim keeps the request language', async () => {
    const { actor } = await run(claims(USER_ID))

    expect(actor).toEqual({
      id: USER_ID,
      email: 'ana@exemplo.com',
      roles: ['MASTER'],
      locale: 'es',
    })
  })

  it('refuses claims that fail the schema with 401', async () => {
    const { actor, status } = await run(claims('not-an-object-id'))

    expect(actor).toBeNull()
    expect(status).toBe(401)
  })
})
