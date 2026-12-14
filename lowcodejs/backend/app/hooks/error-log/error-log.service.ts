import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'
import LoggerService from '#services/logger/logger.service'

import { ErrorLogHookContract } from './error-log.contract'

/**
 * The error envelope the API returns, read from the already serialized body.
 *
 * The read is by hand, and not by schema: they are three fields read from a body the
 * API itself has just serialized. They are three fields, all optional --
 * a schema here would be more ceremony than guarantee.
 *
 * The envelope field is called `code`; the ErrorLog column stays `cause`, and
 * remains. Renaming the column would ask for a migration on a log history, and the name
 * still describes what it keeps -- why the request failed.
 */
type ErrorBody = { message?: string; code?: string; errors?: unknown }

/** The error envelope read back from a serialized response body. */
class ErrorBodyReader {
  static readonly readErrorBody = (payload: string): ErrorBody => {
    const parsed: unknown = JSON.parse(payload)
    if (typeof parsed !== 'object' || parsed === null) return {}

    const body: Record<string, unknown> = { ...parsed }
    const result: ErrorBody = {}

    if (typeof body.message === 'string') result.message = body.message
    if (typeof body.code === 'string') result.code = body.code
    if ('errors' in body) result.errors = body.errors

    return result
  }
}

type ParsedErrorBody = {
  message: string
  cause: string | null
  errors: unknown
}

// 401 is excluded on purpose: "not authenticated" fires in bulk (expired
// session, logout, SSR requests, refresh-token retry) and pollutes the
// history without being a system error. The other 4xx and all 5xx are recorded.
const IGNORED_STATUS: ReadonlySet<number> = new Set<number>([401])

/**
 * A 404 that is an expected answer, and not an error: the shared link preview
 * asks for a draft record, one in the trash or of an old slug, and returns
 * "no preview". Each record opening left a row in the history.
 */
const EXPECTED_NOT_FOUND: ReadonlySet<string> = new Set<string>([
  'GET /tables/:slug/rows/preview',
])

/**
 * The request URL with the query, but without the value of the keys that look like a
 * secret.
 *
 * `request.url` is "the URL of the incoming request"
 * (https://fastify.dev/docs/latest/Reference/Request/), that is, the raw target —
 * query string included. What goes into the query is not this API's choice: a signed
 * storage link (`?signature=`), an e-mail validation token, a key that
 * a client decided to send through there. Stored in clear text, that becomes a credential
 * in a collection with a reading screen; without the query, the error of a filter or of
 * a page has no diagnosis. `LoggerService.recordError` repeats the rule:
 * it is the second barrier.
 */
// An exact `code`, and not contained: it is the magic link code
// (`GET /authentication/magic-link?code=`), which issues a session. Filter `zipCode` and
// `countryCode` stay readable.
const SECRET_QUERY_KEY =
  /password|senha|secret|token|api_?key|signature|^code$/i

@Service()
export default class ErrorLogHookService implements ErrorLogHookContract {
  constructor(private readonly logger: LoggerService) {}

  private safeUrl(url: string): string {
    const index = url.indexOf('?')
    if (index === -1) return url

    const pairs: string[] = []
    for (const [key, value] of new URLSearchParams(url.slice(index + 1))) {
      let safe = value
      if (SECRET_QUERY_KEY.test(key)) safe = '[redacted]'
      pairs.push(`${key}=${safe}`)
    }

    return `${url.slice(0, index)}?${pairs.join('&')}`
  }

  private parseErrorBody(payload: unknown): ParsedErrorBody {
    let message = 'Erro na requisição'
    let cause: string | null = null
    let errors: unknown = null

    if (typeof payload === 'string') {
      try {
        const body = ErrorBodyReader.readErrorBody(payload)
        if (body.message) message = body.message
        if (body.code) cause = body.code
        if (body.errors !== undefined) errors = body.errors
      } catch {
        // Corpo não-JSON (stream/buffer): mantém os defaults.
      }
    }

    return { message, cause, errors }
  }

  /**
   * `onSend` hook: records in the "Histórico de erros" every **error** response
   * (status **>= 400**, except those in `IGNORED_STATUS`): client 4xx AND server
   * 5xx. It also captures the errors the use cases return via Either
   * (they are not thrown, so they do not go through the kernel's error handler).
   * Best-effort: fire-and-forget, it neither delays nor breaks the response to the user.
   *
   * It only records errors of an **authenticated user**: anonymous requests
   * (SSR/public/healthcheck/expired session) are pollution and stay ignored. That is why
   * every error log has an associated user (never "anonymous").
   *
   * The `statusCode` stays stored to differentiate/filter 4xx (client) from 5xx
   * (server) on the screen.
   *
   * `async` is not style: the `onSend` runner only goes on with the chain if the return
   * is thenable (see `SecretLeakHookService.handle`).
   */
  async handle(
    request: FastifyRequest,
    response: FastifyReply,
    payload: unknown,
  ): Promise<unknown> {
    try {
      const userId = request.actor?.id

      const route = `${request.method} ${request.routeOptions?.url ?? ''}`
      const expected =
        response.statusCode === 404 && EXPECTED_NOT_FOUND.has(route)

      if (
        userId &&
        response.statusCode >= 400 &&
        !IGNORED_STATUS.has(response.statusCode) &&
        !expected
      ) {
        const { message, cause, errors } = this.parseErrorBody(payload)

        void this.persist({
          statusCode: response.statusCode,
          message,
          cause,
          method: request.method,
          url: this.safeUrl(request.url),
          userId,
          errors,
        })
      }
    } catch (err) {
      logger.error({ err }, '[Error Log Hook] erro inesperado:')
    }

    return payload
  }

  private async persist(payload: {
    readonly statusCode: number
    readonly message: string
    readonly cause: string | null
    readonly method: string
    readonly url: string
    readonly userId: string
    readonly errors: unknown
  }): Promise<void> {
    try {
      const { userId, ...rest } = payload
      await this.logger.recordError({ ...rest, user: userId })
    } catch (error) {
      logger.error({ err: error }, '[Error Log Hook] falha ao gravar erro:')
    }
  }
}
