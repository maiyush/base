import type { FastifyReply, FastifyRequest } from 'fastify'

/**
 * `onResponse` hook: records the user action in the history (Logger), with the
 * audit of the referenced record resolved from the ROW itself.
 */
export abstract class LoggerHookContract {
  abstract handle(
    request: FastifyRequest,
    response: FastifyReply,
  ): Promise<void>

  /** `preHandler` hook: reads the target audit before the DELETE deletes it. */
  abstract prefetch(request: FastifyRequest): Promise<void>

  /**
   * `preSerialization` hook: keeps the id of the object created by the POST. Returns the
   * payload intact, as a thenable (see `SecretLeakHookService.handle`).
   */
  abstract capture(request: FastifyRequest, payload: unknown): Promise<unknown>
}
