/// <reference types="vite/client" />
import type { ErrorLog } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it, vi } from 'vitest'

import ErrorLogHookService from '#hooks/error-log/error-log.service'
import { ErrorLogMemoryRepository } from '#repositories/error-log/error-log.memory.repository'
import { LoggerMemoryRepository } from '#repositories/logger/logger.memory.repository'
import LoggerService from '#services/logger/logger.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { inRequest } from '#tests/fastify-fixtures'
import { itemAt } from '#tests/item-fixtures'

/**
 * The error history hook stored the raw `request.url`, and `request.url` is the
 * request target with the query string along
 * (https://fastify.dev/docs/latest/Reference/Request/). An e-mail validation
 * token, a storage link signature and a key a client decided to send
 * through there stayed stored in clear text in a collection that has a reading screen.
 */
const ACTOR = actorOf('68b0000000000000000000ff')

/**
 * The `onSend` with the real request and reply: the token account in
 * `request.actor`, the status on the reply and the serialized body.
 */
async function respond(
  hook: ErrorLogHookService,
  shape: { url: string; routeUrl?: string },
  status: number,
  body: string,
): Promise<void> {
  await inRequest(shape, async (request, reply) => {
    request.actor = ACTOR
    reply.status(status)
    await hook.handle(request, reply, body)
  })
}

/** The container hook, recording through `LoggerService` into an in-memory history. */
function makeHook(): {
  hook: ErrorLogHookService
  errors: ErrorLogMemoryRepository
} {
  const errors = new ErrorLogMemoryRepository()
  const hook = configureServiceTest({
    service: ErrorLogHookService,
    mocks: [
      provide(
        LoggerService,
        new LoggerService(new LoggerMemoryRepository(), errors),
      ),
    ],
  })
  return { hook, errors }
}

/** What the error history kept. */
async function stored(errors: ErrorLogMemoryRepository): Promise<ErrorLog[]> {
  return errors.pageMatching({
    criteria: { statuses: [], period: null },
    sort: {},
    skip: 0,
    limit: 100,
  })
}

describe('ErrorLogHookService', () => {
  it('stores the query with the secret value redacted', async () => {
    const { hook, errors } = makeHook()

    await respond(
      hook,
      { url: '/auth/validate?token=eyJhbGciOiJSUzI1NiJ9.cARgA&next=/home' },
      422,
      JSON.stringify({ message: 'Token inválido', code: 'INVALID_TOKEN' }),
    )
    // `persist` is fire-and-forget: it yields the microtask queue before asserting.
    await vi.waitFor(async () => expect(await stored(errors)).toHaveLength(1))

    const logs = await stored(errors)
    expect(itemAt(logs, 0).url).toBe(
      '/auth/validate?token=[redacted]&next=/home',
    )
    expect(JSON.stringify(logs[0])).not.toContain('eyJhbGciOiJSUzI1NiJ9')
  })

  it('redacts the magic link code, which is a session credential', async () => {
    const { hook, errors } = makeHook()

    await respond(
      hook,
      { url: '/authentication/magic-link?code=483920&next=/home' },
      400,
      JSON.stringify({ message: 'Código inválido', code: 'INVALID_CODE' }),
    )
    await vi.waitFor(async () => expect(await stored(errors)).toHaveLength(1))

    expect(itemAt(await stored(errors), 0).url).toBe(
      '/authentication/magic-link?code=[redacted]&next=/home',
    )
  })

  it('a path without a query stays the same', async () => {
    const { hook, errors } = makeHook()

    await respond(
      hook,
      { url: '/rows/68b0' },
      404,
      JSON.stringify({ message: 'Registro não encontrado' }),
    )
    await vi.waitFor(async () => expect(await stored(errors)).toHaveLength(1))

    expect(itemAt(await stored(errors), 0).url).toBe('/rows/68b0')
  })

  it('does not store the expected 404 of the record preview', async () => {
    const { hook, errors } = makeHook()
    await respond(
      hook,
      {
        url: '/tables/clientes/rows/preview?_id=68b0',
        routeUrl: '/tables/:slug/rows/preview',
      },
      404,
      JSON.stringify({ message: 'x' }),
    )
    await respond(
      hook,
      { url: '/tables/clientes/rows/68b0' },
      404,
      JSON.stringify({ message: 'Registro não encontrado' }),
    )
    await vi.waitFor(async () => expect(await stored(errors)).toHaveLength(1))

    expect(itemAt(await stored(errors), 0).url).toBe(
      '/tables/clientes/rows/68b0',
    )
  })
})
