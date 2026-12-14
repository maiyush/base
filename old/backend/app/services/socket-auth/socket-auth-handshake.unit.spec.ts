import { JWT_TYPE, SESSION_SCOPE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { Server } from 'socket.io'
import { describe, expect, it, vi } from 'vitest'

import { UserRepository } from '#repositories/user/user.repository'
import SessionService from '#services/session/session.service'
import SocketAuthService from '#services/socket-auth/socket-auth.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { provide } from '#tests/di-fixtures'
import { connectedSocket } from '#tests/socket-fixtures'

/**
 * The `namespace.use` was async without `try`: a database failure on the session
 * lookup rejected the promise without calling `next`, and the handshake stayed
 * hanging until the client timeout instead of being refused.
 */
type SessionDouble = {
  extractLastCookieValue: () => string | undefined
  currentSessionUser: () => Promise<unknown>
}

type Decoded = ReturnType<Parameters<SocketAuthService['protect']>[1]>

const ACCESS: Decoded = {
  sub: 'u',
  email: 'e',
  role: 'MASTER',
  type: JWT_TYPE.ACCESS,
}

describe('socket-auth: handshake', () => {
  function build(session: SessionDouble): SocketAuthService {
    return configureServiceTest({
      service: SocketAuthService,
      mocks: [
        provide(SessionService, session),
        provide(UserGroupAuthorityService, {}),
        provide(UserRepository, {}),
        provide(WorkspaceLookupService, {}),
      ],
    })
  }

  /** Runs the middleware the service registers and returns what `next` got. */
  async function handshake(
    session: SessionDouble,
    decoded: Decoded = ACCESS,
  ): Promise<Error | undefined> {
    // A real namespace and socket: `use` is spied only to grab the
    // middleware the service registers.
    // No HTTP server: the namespace only registers the middleware.
    const io = new Server()
    const namespace = io.of('/chat')
    const use = vi.spyOn(namespace, 'use')
    build(session).protect(namespace, () => decoded)
    const middleware = use.mock.calls[0]?.[0]
    expect(middleware).toBeDefined()
    const { socket } = await connectedSocket({ cookie: 'x' })

    // The middleware is synchronous and fires the authentication in the background: what
    // proves the refusal is `next` being called with an error, so the spec waits for
    // it, and not for the middleware return.
    const errors: Array<Error | undefined> = []
    await new Promise<void>((resolve) => {
      middleware?.(socket, (error) => {
        errors.push(error)
        resolve()
      })
    })
    expect(errors).toHaveLength(1)
    return errors[0]
  }

  it('a database failure refuses the connection instead of hanging', async () => {
    const error = await handshake({
      extractLastCookieValue: (): string => 'token',
      currentSessionUser: async (): Promise<never> => {
        throw new Error('banco fora do ar')
      },
    })

    expect(error).toBeInstanceOf(Error)
    expect(error).toMatchObject({
      message: 'Falha ao autenticar.',
      data: { code: 'SERVER_ERROR' },
    })
  })

  it('a missing access cookie is refused with AUTHENTICATION_REQUIRED in err.data', async () => {
    const error = await handshake({
      extractLastCookieValue: (): undefined => undefined,
      currentSessionUser: async (): Promise<null> => null,
    })

    // The message stays the same for clients that still match on it.
    expect(error).toMatchObject({
      message: 'Autenticação necessária',
      data: { code: 'AUTHENTICATION_REQUIRED' },
    })
  })

  it('an expired or invalid token is refused with AUTHENTICATION_REQUIRED', async () => {
    const error = await handshake(
      {
        extractLastCookieValue: (): string => 'expired',
        currentSessionUser: async (): Promise<null> => null,
      },
      null,
    )

    expect(error).toMatchObject({
      message: 'Token inválido',
      data: { code: 'AUTHENTICATION_REQUIRED' },
    })
  })

  // `i18n.md` §3: with the token read, the refusal speaks the account language.
  it('answers in the language of the account once the token is read', async () => {
    const error = await handshake(
      {
        extractLastCookieValue: (): string => 'token',
        currentSessionUser: async (): Promise<null> => null,
      },
      { ...ACCESS, locale: 'en' },
    )

    expect(error).toMatchObject({
      message: 'Session expired',
      data: { code: 'SESSION_REVOKED' },
    })
  })

  it('a session whose account is gone is refused with SESSION_REVOKED', async () => {
    const error = await handshake({
      extractLastCookieValue: (): string => 'token',
      currentSessionUser: async (): Promise<null> => null,
    })

    expect(error).toMatchObject({
      message: 'Sessão expirada',
      data: { code: 'SESSION_REVOKED' },
    })
  })

  // A PASSWORD_RECOVERY session opened the notification and job
  // namespaces, which the HTTP middleware keeps to the password change.
  it('refuses a password-recovery session', async () => {
    const service = configureServiceTest({
      service: SocketAuthService,
      mocks: [
        provide(SessionService, {
          extractLastCookieValue: (): string => 'token',
          currentSessionUser: async (): Promise<object> => ({ _id: 'u' }),
        }),
        provide(UserGroupAuthorityService, {}),
        provide(UserRepository, {}),
        provide(WorkspaceLookupService, {}),
      ],
    })
    const io = new Server()
    const namespace = io.of('/notifications')
    const use = vi.spyOn(namespace, 'use')
    service.protect(namespace, () => ({
      sub: 'u',
      email: 'e',
      role: 'REGISTERED',
      type: JWT_TYPE.ACCESS,
      scope: SESSION_SCOPE.PASSWORD_RECOVERY,
    }))
    const middleware = use.mock.calls[0]?.[0]
    const { socket } = await connectedSocket({ cookie: 'x' })

    const errors: Array<Error | undefined> = []
    await new Promise<void>((resolve) => {
      middleware?.(socket, (error) => {
        errors.push(error)
        resolve()
      })
    })

    expect(errors[0]).toBeInstanceOf(Error)
    expect(socket.data.user).toBeUndefined()
  })
})
