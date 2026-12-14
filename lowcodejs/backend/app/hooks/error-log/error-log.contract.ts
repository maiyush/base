import type { FastifyReply, FastifyRequest } from 'fastify'

/**
 * `onSend` hook: records in the "Historico de erros" every response with status
 * >= 400 (except 401), of an authenticated user. It also captures the errors
 * the use-cases return via Either; those are not thrown, so they do not go
 * through the kernel's error handler. Best-effort: it neither delays nor breaks the response.
 */
export abstract class ErrorLogHookContract {
  abstract handle(
    request: FastifyRequest,
    response: FastifyReply,
    payload: unknown,
  ): Promise<unknown>
}
