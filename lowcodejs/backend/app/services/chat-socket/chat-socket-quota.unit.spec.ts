import { JWT_TYPE } from '@lowcodejs/shared'
import type { JWTPayload, User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'
import ChatSocketService from '#services/chat-socket/chat-socket.service'
import { DateContract } from '#services/date/date.contract'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import LlmChatService from '#services/llm-chat/llm-chat.service'
import LlmConfigService from '#services/llm-config/llm-config.service'
import type { LoggerErrorPayload } from '#services/logger/logger.service'
import LoggerService from '#services/logger/logger.service'
import { McpTransportContract } from '#services/mcp-transport/mcp-transport.contract'
import type {
  RateLimitRule,
  RateLimitVerdict,
} from '#services/rate-limit/rate-limit.contract'
import { RateLimitContract } from '#services/rate-limit/rate-limit.contract'
import SessionService from '#services/session/session.service'
import SettingService from '#services/setting/setting.service'
import { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { provide } from '#tests/di-fixtures'
import { connectedSocket } from '#tests/socket-fixtures'

/**
 * Each chat turn is a paid call to the AI provider, and each connection opens
 * an MCP client. `createTurnGate` only serialized turns **per connection**:
 * whoever opened N sockets sent turns without limit. The quota is now
 * per user (`backend.md` §4.10: AI call, per-user limit).
 */
const TOKEN: JWTPayload = {
  sub: 'user-1',
  email: 'pessoa@exemplo.com',
  role: 'MASTER',
  type: JWT_TYPE.ACCESS,
  sessionVersion: 1,
}

type Consumed = { rule: string; key: string }

/** Relogio parado do service (`domain.md` §10). */
const NOW = new Date('2026-01-15T12:00:00.000Z')

function build(allowed: (rule: RateLimitRule) => boolean): {
  service: ChatSocketService
  consumed: Array<Consumed>
  settingsRead: () => number
  recorded: Array<LoggerErrorPayload>
} {
  const consumed: Array<Consumed> = []
  const recorded: Array<LoggerErrorPayload> = []
  let settingsRead = 0
  const user: User = UserFactory.makeUser({
    _id: TOKEN.sub,
    email: TOKEN.email,
  })

  const service = configureServiceTest({
    service: ChatSocketService,
    mocks: [
      provide(SessionService, {
        extractLastCookieValue: (): string => 'token',
        currentSessionUser: async (): Promise<User> => user,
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
      provide(RateLimitContract, {
        consume: async (
          rule: RateLimitRule,
          key: string,
        ): Promise<RateLimitVerdict> => {
          consumed.push({ rule: rule.name, key })
          const ok = allowed(rule)
          return {
            allowed: ok,
            limit: rule.requests,
            remaining: 0,
            resetSeconds: 30,
          }
        },
      }),
      provide(LlmConfigService, {}),
      provide(LlmChatService, {}),
      provide(WorkspaceLookupService, {}),
      provide(McpTransportContract, {}),
      provide(DateContract, new DateFake(NOW)),
      provide(LoggerService, {
        recordError: async (payload: LoggerErrorPayload): Promise<void> => {
          recorded.push(payload)
        },
      }),
    ],
  })

  return {
    service,
    consumed,
    settingsRead: (): number => settingsRead,
    recorded,
  }
}

describe('chat-socket: per-user quota', () => {
  it('a connection above the user quota drops with TOO_MANY_REQUESTS before reading the Setting', async () => {
    const { service, consumed, settingsRead } = build(
      (rule) => rule.name !== 'chat-connection',
    )
    const { socket, emitted } = await connectedSocket({
      cookie: 'access_token=x',
    })

    await service.handleConnection(socket, () => TOKEN)

    expect(consumed).toContainEqual({ rule: 'chat-connection', key: 'user-1' })
    expect(socket.disconnected).toBe(true)
    expect(emitted()).toContainEqual({
      event: 'error',
      payload: {
        message: 'Muitas conexões ao assistente. Tente novamente mais tarde.',
        code: 'TOO_MANY_REQUESTS',
      },
    })
    expect(settingsRead()).toBe(0)
  })

  it('a turn above the user quota is refused with the wait time', async () => {
    const { service, consumed } = build((rule) => rule.name !== 'chat-turn')

    const retryAfter = await service['turnQuotaExceeded']('user-1')

    expect(consumed).toContainEqual({ rule: 'chat-turn', key: 'user-1' })
    expect(retryAfter).toBe(30)
  })

  it('a turn within the quota goes on', async () => {
    const { service } = build(() => true)

    expect(await service['turnQuotaExceeded']('user-1')).toBeNull()
  })
})

describe('chat-socket: an unknown error does not come out raw', () => {
  it('the provider response and the internal host stay only in the log', () => {
    const { service } = build(() => true)
    const providerError = new Error(
      'upstream 500 from http://10.0.0.7:11434/api/chat: {"error":"model secret-x"}',
    )

    const message: string = service['formatChatUserError'](
      providerError,
      new I18nService().translator('pt-BR'),
    )

    expect(message).not.toContain('10.0.0.7')
    expect(message).not.toContain('secret-x')
    expect(message).toBe(
      'Erro inesperado no assistente. Tente novamente; se continuar, avise o administrador.',
    )
  })
})

describe('chat-socket: failed turn', () => {
  it('goes to the error log with the raw cause and the provider', async () => {
    const { service, recorded } = build(() => true)

    await service['recordTurnError'](
      null,
      TOKEN.sub,
      new Error('401 invalid api key'),
      { provider: 'openai', model: 'gpt-x' },
    )

    expect(recorded).toEqual([
      {
        statusCode: 500,
        message: 'Erro no assistente de IA',
        cause: '401 invalid api key',
        method: 'WS',
        url: '/chat',
        user: TOKEN.sub,
        errors: { provider: 'openai', model: 'gpt-x' },
      },
    ])
  })
})
