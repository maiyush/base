import { Service } from 'fastify-decorators'

import type { ErrorLogEntry } from '#repositories/error-log/error-log.repository'
import { ErrorLogRepository } from '#repositories/error-log/error-log.repository'
import type { LoggerEntry } from '#repositories/logger/logger.repository'
import { LoggerRepository } from '#repositories/logger/logger.repository'

/** What a writer hands over; the service redacts it before it is stored. */
export type LoggerRecordPayload = LoggerEntry

export type LoggerErrorPayload = ErrorLogEntry

/**
 * The same literal as `app/hooks/logger/logger.service.ts`, repeated on purpose:
 * `app/` does not import from `app/hooks/`, and this is the **second** barrier. The
 * redaction cannot depend only on the hook — whoever writes to the log is this service, and
 * `chat/internal/llm-chat/` also calls `record` without going through any hook.
 */
const REDACTED = '[redacted]'

/** A field name fragment that only goes into the log already redacted. */
const SECRET_KEY_HINTS = [
  'password',
  'senha',
  'secret',
  'token',
  'apikey',
] as const

/** Enough depth for a request body with a nested object. */
const MAX_SCAN_DEPTH = 6

/**
 * The single writer of the audit and error histories. Writing to the log
 * belongs here: the global hooks and the MCP tool executor write through it,
 * and here the redaction holds for all of them (`DECISIONS.md` #26). What the
 * entry is stored as is the repositories' (`LoggerRepository`,
 * `ErrorLogRepository`).
 */
@Service()
export default class LoggerService {
  constructor(
    private readonly loggers: LoggerRepository,
    private readonly errorLogs: ErrorLogRepository,
  ) {}

  private isSecretKey(key: string): boolean {
    const normalized = key.toLowerCase().replaceAll('_', '')

    return SECRET_KEY_HINTS.some((hint) => normalized.includes(hint))
  }

  /** Path of the first secret field that still carries a value, or `null`. */
  private findUnredacted(
    value: unknown,
    path: string,
    depth: number,
  ): string | null {
    if (depth > MAX_SCAN_DEPTH) return null

    if (Array.isArray(value)) {
      for (const [index, item] of value.entries()) {
        const found = this.findUnredacted(item, `${path}[${index}]`, depth + 1)
        if (found) return found
      }
      return null
    }

    if (!value || typeof value !== 'object') return null

    for (const [key, item] of Object.entries(value)) {
      let child = key
      if (path) child = `${path}.${key}`

      if (this.isSecretKey(key) && item !== null && item !== REDACTED) {
        return child
      }

      const found = this.findUnredacted(item, child, depth + 1)
      if (found) return found
    }

    return null
  }

  /**
   * Refuses the write when a secret field arrives with a value.
   *
   * Fail-closed: whoever calls the log (`app/hooks/logger`, `app/hooks/error-log`
   * and the chat `logMcp`) handles the failure and goes on, so the user request
   * does not break — what is lost is the log line that would carry the credential.
   */
  private assertRedacted(value: unknown, field: string): void {
    const leak = this.findUnredacted(value, '', 0)
    if (!leak) return

    throw new Error(
      `[logger] campo secreto sem redação em ${field}: ${leak}. Ver a allowlist de hooks/logger/logger.service.ts`,
    )
  }

  /**
   * The request path, without the query string — the second barrier, for the
   * same reason as `REDACTED` above.
   *
   * `app/hooks/error-log` and `app/hooks/logger` stored the raw `request.url`, and
   * `request.url` is the request target with the query string included. What travels
   * there is not this API's choice — a signed storage link (`?signature=`),
   * an e-mail validation token, a key some client decided to send in the URL —
   * and the log has a read screen. Cutting only in the hook would leave the next caller
   * (the chat `logMcp` already writes without going through any hook) born with the
   * same leak. The method and the path, which are what identify the
   * request, are still stored.
   */
  private pathOnly(url: string): string {
    const [path = ''] = url.split('?')
    return path
  }

  /** Writes an audit entry; refuses (throws) one that carries a secret. */
  async record(payload: LoggerRecordPayload): Promise<void> {
    this.assertRedacted(payload.content, 'content')

    await this.loggers.append({ ...payload, url: this.pathOnly(payload.url) })
  }

  /**
   * The `errors` of a 422 names the field that failed, and the field may be the
   * secret (`SECRET_REQUIRED_ON_ENDPOINT_CHANGE` points to `MCP_SERVER_TOKEN`).
   * Refusing the write erased the error from the history; here the key stays and the value
   * becomes the marker.
   */
  private redactSecrets(value: unknown, depth: number): unknown {
    if (depth > MAX_SCAN_DEPTH) return value

    if (Array.isArray(value))
      return value.map((item) => this.redactSecrets(item, depth + 1))

    if (!value || typeof value !== 'object') return value

    const result: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) {
      if (this.isSecretKey(key) && item !== null) result[key] = REDACTED
      else result[key] = this.redactSecrets(item, depth + 1)
    }
    return result
  }

  /**
   * The error history keeps the query, which is half of the diagnosis (filter,
   * page, search that failed). Only the value of keys that look like a secret
   * (`token`, `signature`, `password`...) becomes the marker.
   */
  private safeUrl(url: string): string {
    const index = url.indexOf('?')
    if (index === -1) return url

    const pairs: string[] = []
    for (const [key, value] of new URLSearchParams(url.slice(index + 1))) {
      let safe = value
      // Exact `code`: the magic link code, which issues a session.
      const lower = key.toLowerCase()
      if (
        this.isSecretKey(key) ||
        lower.includes('signature') ||
        lower === 'code'
      )
        safe = REDACTED
      pairs.push(`${key}=${safe}`)
    }

    return `${url.slice(0, index)}?${pairs.join('&')}`
  }

  /**
   * Writes an error entry. The `app/hooks/error-log` writes through
   * here, never straight to the collection.
   */
  async recordError(payload: LoggerErrorPayload): Promise<void> {
    const errors = this.redactSecrets(payload.errors, 0)
    this.assertRedacted(errors, 'errors')

    await this.errorLogs.append({
      ...payload,
      errors,
      url: this.safeUrl(payload.url),
    })
  }
}
