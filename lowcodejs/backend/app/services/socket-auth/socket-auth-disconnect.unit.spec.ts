import { JWT_TYPE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { Server } from 'socket.io'
import { describe, expect, it, vi } from 'vitest'

import { TenantScope } from '#core/tenant-scope'
import { UserRepository } from '#repositories/user/user.repository'
import SessionService from '#services/session/session.service'
import SocketAuthService from '#services/socket-auth/socket-auth.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { provide } from '#tests/di-fixtures'
import { connectedSocket } from '#tests/socket-fixtures'

function build(): SocketAuthService {
  return configureServiceTest({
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
}

/**
 * The handshake runs once per connection, so logging out or switching the
 * account must end the open sockets of that user (`backend-fastify.md` §13 item 1;
 * https://socket.io/docs/v4/middlewares/, "Session revocation").
 */
describe('socket-auth: disconnectUser', () => {
  it('disconnects the user room of every protected namespace', () => {
    const io = new Server()
    const chat = io.of('/chat')
    const notifications = io.of('/notifications')
    const service = build()
    const decode = (): {
      sub: string
      email: string
      role: 'MASTER'
      type: 'ACCESS'
    } => ({
      sub: 'u',
      email: 'e',
      role: 'MASTER',
      type: JWT_TYPE.ACCESS,
    })
    service.protect(chat, decode)
    service.protect(notifications, decode)

    const disconnects = [chat, notifications].map((namespace) => {
      const operator = namespace.in(TenantScope.userRoom('u'))
      const disconnect = vi.spyOn(operator, 'disconnectSockets')
      vi.spyOn(namespace, 'in').mockReturnValue(operator)
      return disconnect
    })

    service.disconnectUser('u')

    for (const disconnect of disconnects) {
      expect(disconnect).toHaveBeenCalledWith(true)
    }
  })

  it('does nothing without a user', () => {
    const io = new Server()
    const chat = io.of('/chat')
    const service = build()
    service.track(chat)
    const inRoom = vi.spyOn(chat, 'in')

    service.disconnectUser('')

    expect(inRoom).not.toHaveBeenCalled()
  })

  it('puts an authenticated socket in the room that disconnectUser targets', async () => {
    const io = new Server()
    const chat = io.of('/chat')
    const use = vi.spyOn(chat, 'use')
    build().protect(chat, () => ({
      sub: 'u',
      email: 'e',
      role: 'MASTER',
      type: JWT_TYPE.ACCESS,
    }))
    const middleware = use.mock.calls[0]?.[0]
    const { socket } = await connectedSocket({ cookie: 'x' })

    await new Promise<void>((resolve) => {
      middleware?.(socket, () => resolve())
    })

    expect(socket.rooms.has(TenantScope.userRoom('u'))).toBe(true)
  })
})
