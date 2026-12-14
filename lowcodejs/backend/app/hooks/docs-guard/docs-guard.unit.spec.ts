import { JWT_TYPE, ROLE } from '@lowcodejs/shared'
import type { JWTPayload, User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'
import DocsGuardHookService from '#hooks/docs-guard/docs-guard.service'
import SessionService from '#services/session/session.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { provide } from '#tests/di-fixtures'
import { inRequest, type RequestShape } from '#tests/fastify-fixtures'

/**
 * The API documentation is for the master only; anyone else gets the same 404
 * as a route that does not exist, so the answer does not reveal it.
 */
describe('docs-guard hook', () => {
  const run = (
    shape: RequestShape,
    session: { user: User | null; master: boolean },
  ): ReturnType<typeof inRequest> => {
    const hook = configureServiceTest({
      service: DocsGuardHookService,
      mocks: [
        provide(SessionService, {
          userFromAccessCookie: async (): Promise<User | null> => session.user,
        }),
        provide(UserGroupAuthorityService, {
          isMaster: async (): Promise<boolean> => session.master,
        }),
      ],
    })
    return inRequest(shape, async (request, reply) => {
      await hook.handle(request, reply)
    })
  }

  it('ignores routes outside the documentation', async () => {
    const { passed } = await run(
      { routeUrl: '/tables' },
      { user: null, master: false },
    )

    expect(passed).toBe(true)
  })

  it.each([
    { routeUrl: '/openapi.json' },
    { routeUrl: '/documentation' },
    { routeUrl: '/documentation/*', url: '/documentation/static/index.html' },
  ])('answers 404 to an anonymous visitor on $routeUrl', async (shape) => {
    const { passed, sent } = await run(shape, { user: null, master: false })

    expect(passed).toBe(false)
    expect(sent.status).toBe(404)
    expect(sent.body).toMatchObject({ code: 'ROUTE_NOT_FOUND' })
  })

  it('answers 404 to a signed-in user who is not the master', async () => {
    const { passed, sent } = await run(
      { routeUrl: '/openapi.json' },
      { user: UserFactory.makeUser(), master: false },
    )

    expect(passed).toBe(false)
    expect(sent.status).toBe(404)
  })

  it('lets the master read the documentation', async () => {
    const { passed } = await run(
      { routeUrl: '/openapi.json' },
      { user: UserFactory.makeUser(), master: true },
    )

    expect(passed).toBe(true)
  })
})

/**
 * Cases of the `onRequest` that lived inline in `start/kernel.ts`: the move
 * to a service cannot change the response.
 */
describe('DocsGuardHookService', () => {
  const master: JWTPayload = {
    sub: 'master',
    email: 'm@x.com',
    role: ROLE.MASTER,
    type: JWT_TYPE.ACCESS,
  }

  function makeHook(input: {
    token: string | undefined
    decoded: JWTPayload | null
    isMaster: boolean
  }): DocsGuardHookService {
    const user = UserFactory.makeUser({ _id: 'u' })
    return configureServiceTest({
      service: DocsGuardHookService,
      mocks: [
        provide(SessionService, {
          getRequestCookie: (): string | undefined => input.token,
          verifyToken: async (): Promise<JWTPayload | null> => input.decoded,
          currentSessionUser: async (): Promise<User | null> => user,
          // The same chaining as the real service: cookie, ACCESS token, account.
          userFromAccessCookie: async (): Promise<User | null> => {
            if (!input.token) return null
            if (input.decoded?.type !== JWT_TYPE.ACCESS) return null
            return user
          },
        }),
        provide(UserGroupAuthorityService, {
          isMaster: async (): Promise<boolean> => input.isMaster,
        }),
      ],
    })
  }

  it('ignores a route that is not documentation', async () => {
    const hook = makeHook({ token: undefined, decoded: null, isMaster: false })
    let result: unknown = null
    const { sent } = await inRequest(
      { url: '/health-check', routeUrl: '/health-check' },
      async (request, reply) => {
        result = await hook.handle(request, reply)
      },
    )

    expect(result).toBeUndefined()
    expect(sent.status).toBeNull()
  })

  it('answers 404 to the anonymous one, matching by the route pattern', async () => {
    const hook = makeHook({ token: undefined, decoded: null, isMaster: false })
    const { sent } = await inRequest(
      { url: '/openapi%2Ejson', routeUrl: '/openapi.json' },
      async (request, reply) => {
        await hook.handle(request, reply)
      },
    )

    expect(sent.status).toBe(404)
    expect(sent.body).toEqual({
      message: 'Rota não encontrada',
      status: 404,
      code: 'ROUTE_NOT_FOUND',
    })
  })

  it('answers 404 to whoever is not MASTER', async () => {
    const hook = makeHook({ token: 't', decoded: master, isMaster: false })
    const { sent } = await inRequest(
      { routeUrl: '/documentation/*' },
      async (request, reply) => {
        await hook.handle(request, reply)
      },
    )

    expect(sent.status).toBe(404)
  })

  it('answers 404 to a REFRESH token, even from MASTER', async () => {
    const hook = makeHook({
      token: 't',
      decoded: { ...master, type: JWT_TYPE.REFRESH },
      isMaster: true,
    })
    const { sent } = await inRequest(
      { routeUrl: '/openapi.json' },
      async (request, reply) => {
        await hook.handle(request, reply)
      },
    )

    expect(sent.status).toBe(404)
  })

  it('deixa o MASTER passar', async () => {
    const hook = makeHook({ token: 't', decoded: master, isMaster: true })
    let result: unknown = null
    const { sent } = await inRequest(
      { routeUrl: '/openapi.json' },
      async (request, reply) => {
        result = await hook.handle(request, reply)
      },
    )

    expect(result).toBeUndefined()
    expect(sent.status).toBeNull()
  })
})
