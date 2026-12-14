import { JWT_TYPE, SESSION_SCOPE } from '@lowcodejs/shared'
import type { JWTPayload, User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import ChatSocketService from '#services/chat-socket/chat-socket.service'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import LlmChatService from '#services/llm-chat/llm-chat.service'
import LlmConfigService from '#services/llm-config/llm-config.service'
import LoggerService from '#services/logger/logger.service'
import { McpTransportContract } from '#services/mcp-transport/mcp-transport.contract'
import type { RateLimitVerdict } from '#services/rate-limit/rate-limit.contract'
import { RateLimitContract } from '#services/rate-limit/rate-limit.contract'
import SessionService from '#services/session/session.service'
import SettingService from '#services/setting/setting.service'
import { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { provide } from '#tests/di-fixtures'
import { connectedSocket } from '#tests/socket-fixtures'

/**
 * The Socket.IO handshake runs once per connection. The chat checked the account
 * with `user.findActiveById`, which only filters `trashed: false` — a revoked session
 * and a deactivated account got in, and kept chatting until the token expired.
 *
 * `currentSessionUser` is the line the HTTP middleware and `socket-auth` already
 * use: trash, `status` and `sessionVersion` at once.
 */
const TOKEN: JWTPayload = {
  sub: 'user-1',
  email: 'pessoa@exemplo.com',
  role: 'MASTER',
  type: JWT_TYPE.ACCESS,
  sessionVersion: 2,
}

/** Relogio parado do service (`domain.md` §10). */
const NOW = new Date('2026-01-15T12:00:00.000Z')

function build(currentSessionUser: () => Promise<User | null>): {
  service: ChatSocketService
  settingsRead: () => number
} {
  let settingsRead = 0

  const service = configureServiceTest({
    service: ChatSocketService,
    mocks: [
      provide(SessionService, {
        extractLastCookieValue: (): string => 'token',
        currentSessionUser,
      }),
      provide(SocketAuthContract, {
        resolvePlane: async (): Promise<string> => '',
      }),
      provide(UserGroupAuthorityService, {
        isMaster: async (): Promise<boolean> => true,
      }),
      provide(SettingService, {
        current: async (): Promise<null> => {
          settingsRead += 1
          return null
        },
      }),
      provide(LlmConfigService, {}),
      provide(LoggerService, { recordError: async (): Promise<void> => {} }),
      provide(LlmChatService, {}),
      provide(WorkspaceLookupService, {}),
      provide(McpTransportContract, {}),
      provide(DateContract, new DateFake(NOW)),
      provide(RateLimitContract, {
        consume: async (): Promise<RateLimitVerdict> => ({
          allowed: true,
          limit: 10,
          remaining: 9,
          resetSeconds: 60,
        }),
      }),
    ],
  })

  return { service, settingsRead: (): number => settingsRead }
}

describe('chat-socket: session on the handshake', () => {
  it('a revoked session (old sessionVersion) drops as an expired session', async () => {
    // `null` is what `currentSessionUser` returns when the session generation
    // does not match, the account is in the trash or the `status` is not ACTIVE.
    const { service } = build(async () => null)
    const { socket, emitted } = await connectedSocket({
      cookie: 'access_token=x',
    })

    await service.handleConnection(socket, () => TOKEN)

    expect(socket.disconnected).toBe(true)
    // The message matters: with `findActiveById` the connection also dropped, but
    // later on and for another reason ("assistente nao configurado"), after the
    // socket had already passed the capability guard and read the Setting.
    expect(emitted()).toContainEqual({
      event: 'error',
      payload: { message: 'Sessão expirada', code: 'INVALID_REFRESH_TOKEN' },
    })
  })

  it('a deactivated account does not get to read the assistant Setting', async () => {
    const { service, settingsRead } = build(async () => null)
    const { socket } = await connectedSocket({ cookie: 'access_token=x' })

    await service.handleConnection(socket, () => TOKEN)

    // The refusal comes before any work: if the Setting was read, the deactivated
    // account passed the guard.
    expect(settingsRead()).toBe(0)
  })
})

describe('chat-socket: session scope', () => {
  // The HTTP middleware keeps a PASSWORD_RECOVERY session to the
  // password change; the chat handshake took it as a full session.
  it('refuses a password-recovery session before reading anything', async () => {
    const { service, settingsRead } = build(async () => null)
    const { socket, emitted } = await connectedSocket({
      cookie: 'access_token=x',
    })

    await service.handleConnection(socket, () => ({
      ...TOKEN,
      scope: SESSION_SCOPE.PASSWORD_RECOVERY,
    }))

    expect(socket.disconnected).toBe(true)
    expect(emitted()).toContainEqual({
      event: 'error',
      payload: { message: 'Acesso negado', code: 'FORBIDDEN' },
    })
    expect(settingsRead()).toBe(0)
  })
})

describe('chat-socket: session on every message', () => {
  // The handshake token goes in the `X-Access-Token` of the MCP tools. With the
  // connection open beyond its validity, the message must drop as an expired
  // session (the front renews and reconnects), and not go on to the MCP to give 401.
  function counting(): {
    lookups: () => number
    currentSessionUser: () => Promise<null>
  } {
    let calls = 0
    return {
      lookups: (): number => calls,
      currentSessionUser: async (): Promise<null> => {
        calls += 1
        return null
      },
    }
  }

  it('expired handshake token: refuses without even querying the account', async () => {
    const probe = counting()
    const { service } = build(probe.currentSessionUser)
    const expired = { ...TOKEN, exp: Math.floor(NOW.getTime() / 1000) - 60 }

    expect(await service['sessionStillValid'](expired)).toBe(false)
    expect(probe.lookups()).toBe(0)
  })

  it('token within validity: the decision stays with the account (currentSessionUser)', async () => {
    const probe = counting()
    const { service } = build(probe.currentSessionUser)
    const valid = { ...TOKEN, exp: Math.floor(NOW.getTime() / 1000) + 3600 }

    await service['sessionStillValid'](valid)
    expect(probe.lookups()).toBe(1)
  })
})
