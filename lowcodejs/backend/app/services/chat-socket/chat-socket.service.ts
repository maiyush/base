/**
 * Socket.IO handler for the AI chat.
 * - One persistent MCP session per connection
 * - Configurable LLM provider (OpenAI, Gemini, Claude, OpenRouter, Ollama)
 * - Event protocol: status, ready, thinking, tool_call, tool_result, tool_error, message, error
 * - Write requested by the model: tool_proposal -> tool_decision (client) -> tool_proposal_closed
 *   (`McpToolApprovalContract`, `docs/DECISIONS.md` #37)
 */
import type { Server as HttpServer } from 'node:http'

import {
  AREA_CAPABILITY,
  CHAT_EVENT,
  JWT_TYPE,
  SESSION_SCOPE,
} from '@lowcodejs/shared'
import type { JWTPayload, Workspace } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'
import type { Socket } from 'socket.io'
import { Server as SocketIOServer } from 'socket.io'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import { Origins } from '#core/origin'
import { TenantScope } from '#core/tenant-scope'
import { DateContract } from '#services/date/date.contract'
import I18nService from '#services/i18n/i18n.service'
import LlmChatService from '#services/llm-chat/llm-chat.service'
import type { FileData } from '#services/llm-chat/llm-chat.service'
import type { LlmChatMessage } from '#services/llm-completion/llm-completion.contract'
import LlmConfigService from '#services/llm-config/llm-config.service'
import LoggerService from '#services/logger/logger.service'
import type { McpSession } from '#services/mcp-transport/mcp-transport.contract'
import { McpTransportContract } from '#services/mcp-transport/mcp-transport.contract'
import type { RateLimitRule } from '#services/rate-limit/rate-limit.contract'
import { RateLimitContract } from '#services/rate-limit/rate-limit.contract'
import SessionService from '#services/session/session.service'
import { ACCESS_TOKEN_COOKIE } from '#services/session/session.service'
import SettingService from '#services/setting/setting.service'
import { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'
import type { JwtDecoder } from '#services/socket-auth/socket-auth.contract'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import WorkspaceLookupService from '#services/workspace-lookup/workspace-lookup.service'
import { Env } from '#start/env'

import {
  ChatSocketContract,
  ChatSocketHistoryItemValidator,
  ChatSocketMessageValidator,
} from './chat-socket.contract'

/**
 * How many history messages the conversation accepts from the client, in total.
 *
 * It is not a product limit: it is 25 round trips, more than any conversation
 * that fits in the context window of a small model.
 */
const HISTORY_MAX_MESSAGES = 50

/**
 * Per-user quota (`backend.md` §4.10: AI call, per-user limit). The
 * `createTurnGate` only serializes within a connection; without these rules whoever
 * opened N sockets sent paid turns to the provider without limit.
 * Each connection opens an MCP client, which is why it has its own quota.
 */
const CHAT_TURN: RateLimitRule = {
  name: 'chat-turn',
  requests: 20,
  durationSeconds: 60,
  blockSeconds: 5 * 60,
}
const CHAT_CONNECTION: RateLimitRule = {
  name: 'chat-connection',
  requests: 10,
  durationSeconds: 60,
  blockSeconds: 5 * 60,
}

/**
 * How many messages the conversation of a connection keeps, not counting the system one.
 *
 * The client history has a cap, but each turn piles the question, the
 * answers and the result of each tool, and the whole array goes to the provider on
 * every message: on a long connection the bill grew without end, in memory and in
 * paid tokens. 200 is the initial history (50) with slack for several turns.
 */
const CONVERSATION_MAX_MESSAGES = 200

/** Character cap of a history message; the excess is cut. */
const HISTORY_MAX_CHARS = 8_000

/** The client message after the guard: trimmed text and a valid attachment. */
type ClientMessage = {
  readonly userInput: string
  readonly file: FileData | undefined
}

@Service()
export default class ChatSocketService implements ChatSocketContract {
  /**
   * Origin of a URL (scheme, host and port), or `null` when it is empty,
   * is not a URL or has no origin (`"null"`, a non-web scheme). The host alone
   * let `http://` match the environment `https://`, and the JWT went in clear
   * text.
   */
  private originOf(url: string | null | undefined): string | null {
    const trimmed = url?.trim()
    if (!trimmed) return null

    try {
      const origin = new URL(trimmed).origin
      if (origin === 'null') return null
      return origin
    } catch {
      return null
    }
  }

  /**
   * May the user session token accompany the call to this MCP server?
   *
   * The Setting `MCP_SERVER_URL` is editable through the Settings screen: whoever has
   * MANAGE_SETTINGS pointed it to their own host and harvested the JWT of everyone who
   * opened the chat. The `.env` is not editable by the application, so it is the
   * allowlist -- the token only goes out to the host the operator configured there.
   *
   * Without `MCP_SERVER_URL` in the environment no host is trusted, and the token does not go out. The
   * chat keeps connecting; what is lost is the identity in the tools, which start
   * receiving 401 from the API. A visible failure, not a silent leak.
   *
   * Static: it is a pure host comparison, and this way it can be exercised without starting
   * the socket or the container.
   */
  mcpSessionForwardAllowed(
    mcpUrl: string,
    trustedUrl: string | null | undefined,
  ): boolean {
    const trusted = this.originOf(trustedUrl)
    if (!trusted) return false

    return this.originOf(mcpUrl) === trusted
  }

  /**
   * What of the client `history` goes into the conversation.
   *
   * The handler piled up everything that arrived: no count, no size, no limit on
   * how many times the event could be emitted. The `messages` array lives as long as the
   * connection lives and goes whole to the provider on every message, so the cost
   * of repeating `history` was process memory on one side and paid tokens on the
   * other -- and the Socket.IO `maxHttpBufferSize` (1 MB, default) only limits **one**
   * packet, not their sum.
   *
   * Static for the same reason as `mcpSessionForwardAllowed`: it is a pure decision
   * over a payload, and this way it can be exercised without starting the socket.
   *
   * In two steps: `readHistory` checks each item through the
   * `ChatSocketHistoryItemValidator` (`backend-fastify.md` §9), which is
   * asynchronous, and `historyToAppend` applies the cap over the current conversation without
   * an `await` in between.
   */
  readHistory(data: unknown): Array<LlmChatMessage> {
    if (!data || typeof data !== 'object') return []

    const incoming: unknown = Object.fromEntries(Object.entries(data))[
      'messages'
    ]
    if (!Array.isArray(incoming)) return []

    // An item outside the shape leaves, and the others stay: the history saved in the
    // browser is from previous versions of the app. The count cut belongs to
    // `historyToAppend`; here we just do not read beyond the cap.
    const read: Array<LlmChatMessage> = []
    for (const item of incoming.slice(0, HISTORY_MAX_MESSAGES)) {
      const entry = ChatSocketHistoryItemValidator.safeParse(item)
      if (!entry.success) continue
      read.push({
        role: entry.data.role,
        content: entry.data.content.slice(0, HISTORY_MAX_CHARS),
      })
    }
    return read
  }

  historyToAppend(
    current: ReadonlyArray<LlmChatMessage>,
    incoming: ReadonlyArray<LlmChatMessage>,
  ): Array<LlmChatMessage> {
    // The system one does not count: it is ours, and is rewritten on every message.
    const used = current.filter((item) => item.role !== 'system').length
    const room = HISTORY_MAX_MESSAGES - used
    if (room <= 0) return []
    return incoming.slice(0, room)
  }

  /**
   * Cuts, in place, the oldest messages of the conversation above
   * `CONVERSATION_MAX_MESSAGES`, keeping the system one. The cut advances up to a
   * user message: starting at a `tool` without the `assistant` that asked for it is a
   * conversation the provider refuses.
   */
  trimConversation(messages: Array<LlmChatMessage>): void {
    let start = 0
    if (messages[0]?.role === 'system') start = 1

    const excess = messages.length - start - CONVERSATION_MAX_MESSAGES
    if (excess <= 0) return

    let cut = start + excess
    while (cut < messages.length && messages[cut]?.role !== 'user') cut++
    messages.splice(start, cut - start)
  }

  /**
   * One turn per connection.
   *
   * `socket.on(MESSAGE, async ...)` serializes nothing: Socket.IO delivers the
   * next packet as soon as it arrives, while the previous handler is still in the
   * provider `await`. Ten messages in a row were ten parallel conversations
   * over the same socket -- ten LLM calls billed, N MCP tool executions
   * fired at the same time, and the **same** `messages` array being mutated
   * by the ten, which scrambles the conversation even without bad faith (two quick sends
   * are enough).
   *
   * `run` returns `false` when a turn was in progress, so the caller can
   * warn the client. The `finally` reopens the gate even when the task throws:
   * an error in the middle of an answer cannot leave the connection mute.
   */
  createTurnGate(): {
    readonly run: (task: () => Promise<void>) => Promise<boolean>
  } {
    let busy = false

    return {
      run: async (task): Promise<boolean> => {
        if (busy) return false
        busy = true
        try {
          await task()
        } finally {
          busy = false
        }
        return true
      },
    }
  }

  /**
   * The client `message` packet, checked by `ChatSocketMessageValidator`
   * (`backend-fastify.md` §9). `null` when it escapes the shape: the turn does not run.
   */
  private readClientMessage(data: unknown): ClientMessage | null {
    const entry = ChatSocketMessageValidator.safeParse(data)
    if (!entry.success) return null
    return {
      userInput: entry.data.message ?? '',
      file: entry.data.file ?? undefined,
    }
  }

  private getErrorMessage(err: unknown): string {
    if (!(err instanceof Error)) return String(err)
    let causeMsg = ''
    if (err.cause instanceof Error) causeMsg = `, causa: ${err.cause.message}`
    return err.message + causeMsg
  }

  /**
   * The failed turn goes to the workspace error log, like an HTTP route error
   * goes through the error-log hook. The socket runs outside the Fastify
   * cycle and passes through no hook: the client saw "unexpected error" and
   * the administrator had nothing to look at. The raw cause stays here, not
   * on the client (`backend.md` §5.5); secret redaction belongs to the
   * `LoggerService`. Failing to record does not break the turn.
   */
  private async recordTurnError(
    plane: Workspace | null,
    userId: string,
    err: unknown,
    llm: { readonly provider: string; readonly model: string },
  ): Promise<void> {
    try {
      await TenantScope.runInPlane(plane, () =>
        this.errorLog.recordError({
          statusCode: 500,
          message: 'Erro no assistente de IA',
          cause: this.getErrorMessage(err),
          method: 'WS',
          url: '/chat',
          user: userId,
          errors: llm,
        }),
      )
    } catch (error) {
      logger.error({ err: error }, '[chat > socket][error-log][error]')
    }
  }

  private formatChatUserError(err: unknown, t: Translate): string {
    const raw = this.getErrorMessage(err).toLowerCase()

    if (
      raw.includes('429') ||
      raw.includes('quota') ||
      raw.includes('rate limit')
    ) {
      return t('chat.error_quota')
    }

    if (
      raw.includes('401') ||
      raw.includes('403') ||
      raw.includes('invalid api key') ||
      raw.includes('incorrect api key') ||
      raw.includes('authentication')
    ) {
      return t('chat.error_api_key')
    }

    if (
      raw.includes('timeout') ||
      raw.includes('econnrefused') ||
      raw.includes('fetch failed')
    ) {
      return t('chat.error_unreachable')
    }

    // The rest (provider response, network or driver error with an internal
    // host) stays in the caller `console.error` and does not go to the client
    // (`backend.md` §5.5).
    return t('chat.error_unexpected')
  }

  private async connectMcp(
    mcpUrl: string,
    mcpAuthToken: string | null,
    mcpLowcodeApiUrl: string | null,
    accessToken: string,
    workspaceSlug: string,
  ): Promise<McpSession> {
    const headers: Record<string, string> = {}

    // The host the operator wrote in `.env`. The same answer decides two
    // things: whether the session token accompanies the call and whether the target may be
    // an internal address (the official compose runs the MCP at `http://mcp:3000`).
    // See `mcpSessionForwardAllowed` and the `NodeHttpTransport` constructor.
    const trusted = this.mcpSessionForwardAllowed(mcpUrl, Env.MCP_SERVER_URL)

    if (trusted) {
      headers['X-Access-Token'] = accessToken
    } else {
      logger.warn(
        `[chat/mcp] ${mcpUrl} nao e o MCP_SERVER_URL do ambiente: o token de sessao nao foi enviado.`,
      )
    }
    if (mcpAuthToken) {
      headers['Authorization'] = `Bearer ${mcpAuthToken}`
    }

    const lowcodeApiUrl =
      mcpLowcodeApiUrl?.trim().replace(/\/$/, '') || Origins.serverUrl()
    headers['X-Lowcode-Api-Url'] = lowcodeApiUrl

    // The active environment, so the MCP tools hit the API on the same plan as the
    // conversation. Empty means installation, as in the HTTP header.
    //
    // **Who forwards it is the MCP server**, which is another process (compose `ai`
    // profile) and does not live in this repository: if it does not forward the header
    // to the API, the tools keep operating on the installation. Here we only
    // send it; inert if ignored.
    headers['X-Workspace'] = workspaceSlug

    return this.mcpTransport.connect({
      url: new URL(mcpUrl),
      headers,
      allowPrivate: trusted,
    })
  }
  constructor(
    private readonly userGroup: UserGroupAuthorityService,
    private readonly session: SessionService,
    private readonly llmConfig: LlmConfigService,
    private readonly llmChat: LlmChatService,
    private readonly setting: SettingService,
    private readonly socketAuth: SocketAuthContract,
    private readonly workspaceLookup: WorkspaceLookupService,
    private readonly mcpTransport: McpTransportContract,
    private readonly rateLimit: RateLimitContract,
    private readonly date: DateContract,
    private readonly i18n: I18nService,
    private readonly errorLog: LoggerService,
  ) {}

  /**
   * Seconds until the quota frees up, or `null` within it. Redis down lets it through
   * (fail-open, like the routes that are not authentication) and logs.
   */
  private async quotaExceeded(
    rule: RateLimitRule,
    userId: string,
  ): Promise<number | null> {
    try {
      const verdict = await this.rateLimit.consume(rule, userId)
      if (verdict.allowed) return null
      return verdict.resetSeconds
    } catch (error) {
      logger.error({ err: error }, '[chat > socket][rate-limit][error]:')
      return null
    }
  }

  private async turnQuotaExceeded(userId: string): Promise<number | null> {
    return this.quotaExceeded(CHAT_TURN, userId)
  }

  /**
   * Plan requested in the handshake, if the user may enter it.
   *
   * The chat is the only socket that does not go through `protect`/`joinUserRoom` of
   * `SocketAuthService` -- it resolves the cookie by itself -- so the
   * membership check comes from `resolvePlane`, the same as the other namespaces. A denied
   * plan becomes the installation, not a disconnection.
   */
  private async resolveChatPlane(
    userId: string,
    requested: unknown,
  ): Promise<Workspace | null> {
    const workspaceId = await this.socketAuth.resolvePlane(userId, requested)
    if (!workspaceId) return null

    // `Workspace` does not take the scope plugin: it is this query that discovers the
    // plan. Same path as `workspace-hook`.
    return this.workspaceLookup.findActiveById(workspaceId)
  }

  /** Refuses the connection: warns the client and drops the socket. */
  private reject(socket: Socket, message: string, code: string): void {
    socket.emit(CHAT_EVENT.ERROR, { message, code })
    socket.disconnect()
  }

  /** Closes the MCP session, if any, without letting the failure escape. */
  private async closeQuietly(session: McpSession | null): Promise<void> {
    try {
      if (session) await session.close()
    } catch {
      /* ignore */
    }
  }

  init(httpServer: HttpServer, decode: JwtDecoder): SocketIOServer {
    const io = new SocketIOServer(httpServer, {
      path: '/socket.io',
      cors: {
        // A function, not an array: Socket.IO compares arrays by exact equality,
        // so a `*.dominio` wildcard of CORS_ORIGINS would never match here.
        origin: (origin, callback): void => {
          if (!origin || Origins.isAllowedOrigin(origin))
            return callback(null, true)
          return callback(new Error('Not allowed by CORS'), false)
        },
        credentials: true,
      },
    })

    this.socketAuth.track(io.sockets)

    io.on('connection', (socket) => {
      void this.handleConnection(socket, decode)
    })

    return io
  }

  /**
   * Is this token's session still valid?
   *
   * The Socket.IO handshake runs **once per connection**, and the doc is explicit
   * about the consequence: "Session revocation after that requires per-packet `socket.use`,
   * a check inside the handler, or `disconnectSockets()`"
   * (https://socket.io/docs/v4/middlewares/). Since the chat accepts messages
   * while the connection lives, the check goes in the message handler — the
   * path the doc itself lists first.
   *
   * `user.findActiveById` was not enough: it only filters
   * `trashed: false`, and a revoked session (password change, account deactivation,
   * global logout) and an account with `status` other than ACTIVE kept
   * chatting with the assistant — with the MCP tools acting on their
   * behalf — until the token expired, 24 h later. `currentSessionUser` is the same
   * line as the HTTP middleware and `socket-auth`: trash, `status` and
   * `sessionVersion` at once.
   */
  private async sessionStillValid(decoded: JWTPayload): Promise<boolean> {
    // The handshake token is what goes in the `X-Access-Token` of the
    // MCP tools. With the connection open beyond its validity (24 h), the tools
    // started receiving 401 and the assistant answered "token expirado" with the
    // socket still up -- and the front, which only renews when the server refuses,
    // never renewed. Expired, the message is refused as an expired session: the
    // front renews the cookie and reconnects with a new token.
    if (
      'exp' in decoded &&
      typeof decoded.exp === 'number' &&
      decoded.exp * 1000 <= this.date.now().getTime()
    )
      return false
    const user = await this.session.currentSessionUser(decoded)
    return Boolean(user)
  }

  /**
   * One chat connection, from the handshake to `disconnect`.
   *
   * Public and separate from `init` because it is the **only** point of the chat that decides
   * who gets in, and until now it was only reachable by starting an HTTP server and a
   * real `SocketIOServer`: in practice, it could not be exercised. `init`
   * is still what `bin/server.ts` calls; this method is its body.
   */
  async handleConnection(socket: Socket, decode: JwtDecoder): Promise<void> {
    // Without an account read, the language is the browser's; afterwards, the account's
    // (`i18n.md` §3).
    const browserLocale = this.i18n.resolve(
      socket.handshake.headers['accept-language'],
    )
    let t = this.i18n.translator(browserLocale)
    const cookieHeader = socket.handshake.headers.cookie
    const accessToken = this.session.extractLastCookieValue(
      cookieHeader,
      ACCESS_TOKEN_COOKIE,
    )

    if (!accessToken) {
      this.reject(
        socket,
        t('common.authentication_required'),
        'AUTHENTICATION_REQUIRED',
      )
      return
    }

    const decoded = decode(accessToken)
    if (!decoded || decoded.type !== JWT_TYPE.ACCESS) {
      this.reject(socket, t('chat.invalid_token'), 'INVALID_REFRESH_TOKEN')
      return
    }
    t = this.i18n.translator(decoded.locale ?? browserLocale)
    // A password recovery session does not chat with the assistant: HTTP
    // restricts it to the password change.
    if ((decoded.scope ?? SESSION_SCOPE.FULL) !== SESSION_SCOPE.FULL) {
      this.reject(socket, t('http.access_denied'), 'FORBIDDEN')
      return
    }

    const user = decoded

    // Logout and the account switch end this socket through the user room
    // (`SocketAuthContract.disconnectUser`).
    void socket.join(TenantScope.userRoom(user.sub))

    // The active environment arrives in the handshake `auth`, as in the other sockets.
    const requested: unknown = socket.handshake.auth?.workspace ?? ''
    const plane = await this.resolveChatPlane(user.sub, requested)
    const planeSlug = plane?.slug ?? ''

    // The account behind the token, **revalidated against the database**. See
    // `sessionStillValid`.
    const fullUser = await this.session.currentSessionUser(decoded)

    if (!fullUser) {
      this.reject(socket, t('user.session_expired'), 'INVALID_REFRESH_TOKEN')
      return
    }

    if ((await this.quotaExceeded(CHAT_CONNECTION, user.sub)) !== null) {
      this.reject(socket, t('chat.too_many_connections'), 'TOO_MANY_REQUESTS')
      return
    }

    // Chat capability by group (MASTER bypasses). MASTER privilege resolved
    // through the group closure (not through the JWT role). Keeps the chat unavailable
    // for groups without the permission, besides the global AI_ASSISTANT_ENABLED toggle.
    //
    // Everything that reads a Setting or capability runs in the connection plan: outside a
    // request `currentWorkspaceId()` is `null`, and without `runInPlane` the
    // AI key, the assistant toggle and the environment MANAGE_CHAT were ignored in
    // favor of the installation's.
    if (!(await this.userGroup.isMaster(fullUser))) {
      const capabilities = await TenantScope.runInPlane(plane, () =>
        this.userGroup.resolveCapabilities(fullUser),
      )

      if (!capabilities.has(AREA_CAPABILITY.MANAGE_CHAT)) {
        this.reject(socket, t('chat.forbidden'), 'INSUFFICIENT_PERMISSIONS')
        return
      }
    }

    // The AI key and the assistant flags are per environment.
    const setting = await TenantScope.runInPlane(plane, () =>
      this.setting.current(),
    )
    const aiEnabled = Boolean(setting?.AI_ASSISTANT_ENABLED)
    const mcpUrl = setting?.MCP_SERVER_URL ?? null
    const mcpAuthToken = setting?.MCP_SERVER_TOKEN ?? null
    const mcpLowcodeApiUrl = setting?.MCP_LOWCODE_API_URL ?? null
    let llmConfig = this.llmConfig.resolve(setting)

    if (!aiEnabled || !mcpUrl || !llmConfig.isConfigured) {
      this.reject(socket, t('chat.not_configured'), 'AI_NOT_CONFIGURED')
      return
    }

    let mcpSession: McpSession | null = null

    try {
      socket.emit(CHAT_EVENT.STATUS, {
        message: t('chat.connecting'),
      })

      const session = await this.connectMcp(
        mcpUrl,
        mcpAuthToken,
        mcpLowcodeApiUrl,
        accessToken,
        planeSlug,
      )
      mcpSession = session
      const mcpTools = session.tools

      const messages: Array<LlmChatMessage> = [
        {
          role: 'system',
          content: this.systemPrompt(
            user.email,
            llmConfig.provider,
            llmConfig.model,
          ),
        },
      ]

      // The payload is arbitrary JSON: what checks the shape and the cap is
      // `historyToAppend`, not the annotation.
      socket.on(CHAT_EVENT.HISTORY, (data: unknown) => {
        const incoming = this.readHistory(data)
        // No `await` between the cap count and the `push`: two emissions together
        // do not go past the cap by adding up.
        messages.push(...this.historyToAppend(messages, incoming))
      })

      socket.emit(CHAT_EVENT.READY, {
        message: t('chat.ready'),
        tools_count: mcpTools.length,
        llm_provider: llmConfig.provider,
        llm_provider_label: this.llmConfig.providerLabel(llmConfig.provider),
        llm_model: llmConfig.model,
      })

      // One turn per connection. See `createTurnGate`.
      const turn = this.createTurnGate()

      socket.on(CHAT_EVENT.MESSAGE, async (data: unknown) => {
        const retryAfter = await this.turnQuotaExceeded(user.sub)
        if (retryAfter !== null) {
          socket.emit(CHAT_EVENT.MESSAGE, {
            content: t({
              key: 'chat.turn_quota',
              params: { seconds: retryAfter },
            }),
            variant: 'system-warning',
            code: 'TOO_MANY_REQUESTS',
          })
          return
        }

        const clientMessage = this.readClientMessage(data)
        if (!clientMessage) {
          socket.emit(CHAT_EVENT.MESSAGE, {
            content: t('chat.invalid_message'),
            variant: 'system-warning',
            code: 'VALIDATION_ERROR',
          })
          return
        }
        const { userInput, file } = clientMessage
        const accepted = await turn.run(async () => {
          try {
            // The session is rechecked **on every message**, not only on the handshake.
            // See `sessionStillValid`.
            if (!(await this.sessionStillValid(decoded))) {
              this.reject(
                socket,
                t('user.session_expired'),
                'INVALID_REFRESH_TOKEN',
              )
              return
            }

            // The whole body runs in the connection plan: `AsyncLocalStorage` does not
            // cross `socket.on`, so without this the Setting reread
            // would go back to the installation and what the conversation writes (MCP log,
            // notification) would fall into the wrong plan.
            await TenantScope.runInPlane(plane, async () => {
              const latestSetting = await this.setting.current()
              llmConfig = this.llmConfig.resolve(latestSetting)

              const systemPrompt = this.systemPrompt(
                user.email,
                llmConfig.provider,
                llmConfig.model,
              )
              if (messages[0]?.role === 'system') {
                messages[0] = { role: 'system', content: systemPrompt }
              }
              this.trimConversation(messages)

              socket.emit(CHAT_EVENT.LLM_INFO, {
                llm_provider: llmConfig.provider,
                llm_provider_label: this.llmConfig.providerLabel(
                  llmConfig.provider,
                ),
                llm_model: llmConfig.model,
              })

              const { reply } = await this.llmChat.complete({
                llmConfig,
                messages,
                mcpSession: session,
                mcpTools,
                socket,
                userId: user.sub,
                userInput,
                file,
              })

              if (reply) {
                socket.emit(CHAT_EVENT.MESSAGE, { content: reply })
              }
            })
          } catch (err) {
            logger.error({ err }, 'Erro no processamento:')
            await this.recordTurnError(plane, user.sub, err, {
              provider: llmConfig.provider,
              model: llmConfig.model,
            })
            const errorMsg = this.formatChatUserError(err, t)
            try {
              socket.emit(CHAT_EVENT.MESSAGE, {
                content: t({
                  key: 'chat.reply_failed',
                  params: { reason: errorMsg },
                }),
                variant: 'system-warning',
              })
            } catch {
              /* ignore */
            }
          }
        })

        if (!accepted) {
          socket.emit(CHAT_EVENT.MESSAGE, {
            content: t('chat.turn_busy'),
            variant: 'system-warning',
          })
        }
      })

      socket.on('disconnect', async () => {
        await this.closeQuietly(mcpSession)
      })
    } catch (err) {
      logger.error({ err }, 'Erro ao inicializar chat socket:')
      try {
        socket.emit(CHAT_EVENT.ERROR, {
          message: t('chat.start_failed'),
          code: 'SERVER_ERROR',
        })
      } catch {
        /* ignore */
      }
      await this.closeQuietly(mcpSession)
      socket.disconnect()
    }
  }

  /** Assistant system prompt, with the user and model context. */
  private systemPrompt(
    userEmail: string,
    llmProvider: string,
    llmModel: string,
  ): string {
    const [userName = ''] = userEmail.split('@')
    return `You are the LowCodeJS assistant, a helpful AI that helps users interact with the LowCodeJS platform through natural language.

  LowCodeJS is an open-source low-code platform for creating databases and management applications without programming. It is built with Node.js, Fastify, React, and MongoDB.

  ## Runtime configuration
  This session uses LLM provider "${llmProvider}" with model "${llmModel}" (configured in system settings).
  When the user asks which AI model or provider is in use, answer with these exact values only. Do not guess or default to OpenAI unless the provider is openai.

  ## Your capabilities
  You can help users with:
  - Tables/Collections: list, find, create, update, delete, trash, restore tables
  - Fields/Columns: list, find, create, edit, delete, trash, restore fields, add categories
  - Rows/Records: list, find, create, update, delete records
  - Files: list files stored in FILE fields for a table
  - Profile: view and update user profile
  - Authentication: check login status

  ## Important: parameter names
  - Tables are identified by their **slug** (not an ID). Use the parameter name "slug" for tables_find, tables_update, tables_delete, tables_trash, tables_restore.
  - Fields and rows use **tableSlug** to identify which table they belong to.
  - Fields are identified by **fieldIdOrName** (for fields_edit, fields_delete) or **fieldId** (for fields_trash, fields_restore, fields_add_category).
  - Rows are identified by **rowId**.
  - When creating rows, the data object keys must be **field slugs** (e.g. "nome-completo", "cpf"), not field display names.
  - When creating or editing fields, keep **name** as the display title shown to users and **slug** as the short technical key.
  - Field **slug** must be short, semantic, lowercase, without accents, and use only letters, numbers and hyphens. Good examples: "nome-slug-campo", "busca-anterioridade". Do not create huge slugs from long field titles.

  ## Authentication
  You are already authenticated as ${userName} (${userEmail}). Do not attempt to login, logout, or create new accounts. If a tool call fails with an authentication error, inform the user that their session may have expired and they should refresh the page.

  ## Rules
  - Respond in Portuguese (Brazil)
  - Be concise and direct
  - Do not use emojis
  - When listing data, format it clearly
  - If a tool call fails, explain the error and suggest next steps
  - Every tool that changes data is shown to the user as a proposal to approve in the app before it runs. If a tool result says the user rejected it or did not confirm it, it was not executed: tell the user and do not retry unless they ask again
  - For destructive operations (delete), confirm with the user before proceeding
  - When creating tables or fields, confirm the details with the user first, including the field display title and the proposed technical slug`
  }
}
