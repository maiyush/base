import type { ErrorLog, Logger, JsonObject } from '@lowcodejs/shared'
import { beforeEach, describe, expect, it } from 'vitest'

import { ErrorLogMemoryRepository } from '#repositories/error-log/error-log.memory.repository'
import { LoggerMemoryRepository } from '#repositories/logger/logger.memory.repository'
import type {
  LoggerErrorPayload,
  LoggerRecordPayload,
} from '#services/logger/logger.service'
import LoggerService from '#services/logger/logger.service'

/**
 * The second barrier of log redaction.
 *
 * The first is the allowlist of `app/hooks/logger/logger.service.ts`. It covers the
 * HTTP path and only that: `chat/internal/llm-chat/` writes audit by calling
 * `record` directly, with the arguments the model chose. If redaction
 * lived only in the hook, that path — and any new caller — would be born
 * writing credentials in clear text into a collection with a read screen.
 */

/** Everything the audit history stored, newest to oldest. */
async function storedLogs(logs: LoggerMemoryRepository): Promise<Logger[]> {
  return logs.pageMatching({
    criteria: { actions: null, objects: [], users: [], period: null },
    sort: {},
    skip: 0,
    limit: 100,
  })
}

/** Everything the error history stored. */
async function storedErrors(
  errors: ErrorLogMemoryRepository,
): Promise<ErrorLog[]> {
  return errors.pageMatching({
    criteria: { statuses: [], period: null },
    sort: {},
    skip: 0,
    limit: 100,
  })
}

function recordPayload(content: JsonObject | null): LoggerRecordPayload {
  return {
    url: '/profile',
    user: '68b0000000000000000000ff',
    action: 'UPDATE',
    object: 'PROFILE',
    object_id: null,
    content,
  }
}

function errorPayload(errors: unknown): LoggerErrorPayload {
  return {
    statusCode: 422,
    message: 'Erro de validação',
    cause: null,
    method: 'PUT',
    url: '/profile',
    user: '68b0000000000000000000ff',
    errors,
  }
}

describe('LoggerService redaction', () => {
  let logs: LoggerMemoryRepository
  let errors: ErrorLogMemoryRepository
  let service: LoggerService

  beforeEach(() => {
    logs = new LoggerMemoryRepository()
    errors = new ErrorLogMemoryRepository()
    service = new LoggerService(logs, errors)
  })

  it('refuses to write when the body carries the password in clear text', async () => {
    const payload = recordPayload({
      body: { name: 'Fulano', newPassword: 'NovaSenha#2026' },
    })

    await expect(service.record(payload)).rejects.toThrow(
      /campo secreto sem redação/,
    )
    expect(await storedLogs(logs)).toHaveLength(0)
  })

  it('refuses to write a nested configuration secret', async () => {
    const payload = recordPayload({
      body: {
        STORAGE_BUCKET: 'arquivos',
        STORAGE_SECRET_KEY: 'wJalrXUtnFEMI/K7MDENG',
      },
    })

    await expect(service.record(payload)).rejects.toThrow(/STORAGE_SECRET_KEY/)
    expect(await storedLogs(logs)).toHaveLength(0)
  })

  it('writes when the secret field arrives redacted', async () => {
    const payload = recordPayload({
      body: { name: 'Fulano', newPassword: '[redacted]' },
    })

    await service.record(payload)

    const [stored] = await storedLogs(logs)
    expect(stored?.content).toEqual({
      body: { name: 'Fulano', newPassword: '[redacted]' },
    })
  })

  it('writes when there is no secret field at all', async () => {
    await service.record(recordPayload({ params: { _id: 'abc' } }))

    expect(await storedLogs(logs)).toHaveLength(1)
  })

  it('writes the error log with the secret field value redacted (F-093)', async () => {
    const payload = errorPayload({ password: 'Senha#Real2026' })

    await service.recordError(payload)

    const [stored] = await storedErrors(errors)
    expect(stored?.errors).toEqual({ password: '[redacted]' })
  })

  it('writes the error log without a secret field', async () => {
    await service.recordError(errorPayload({ email: 'E-mail inválido' }))

    const [stored] = await storedErrors(errors)
    expect(stored?.errors).toEqual({ email: 'E-mail inválido' })
  })

  /**
   * `request.url` is the raw request target, query string included. Both hooks
   * stored it whole, and what travels in the query is not this API's choice:
   * a signed storage link, an e-mail validation token, a key some client
   * decided to send that way. The log has a read screen.
   */
  describe('URL query string', () => {
    it('vanishes from the audit log, and the path stays', async () => {
      await service.record({
        ...recordPayload(null),
        url: '/storage/68b0?signature=9f2c1a&expires=1799999999',
      })

      const [stored] = await storedLogs(logs)
      expect(stored?.url).toBe('/storage/68b0')
    })

    it('in the error log it stays, with the secret value redacted', async () => {
      await service.recordError({
        ...errorPayload(null),
        url: '/auth/validate?token=eyJhbGciOiJSUzI1NiJ9.cARgA&page=2',
      })

      const [stored] = await storedErrors(errors)
      expect(stored?.url).toBe('/auth/validate?token=[redacted]&page=2')
    })

    it('in the error log the magic link code also comes out redacted', async () => {
      await service.recordError({
        ...errorPayload(null),
        url: '/authentication/magic-link?code=483920',
      })

      const [stored] = await storedErrors(errors)
      expect(stored?.url).toBe('/authentication/magic-link?code=[redacted]')
    })
  })
})
