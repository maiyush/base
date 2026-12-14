import type { FastifyReply, FastifyRequest } from 'fastify'

/**
 * Detector of a secret leaving in the response.
 *
 * The row password mask is applied by the **caller**: each use-case that
 * returns a row calls `RowSecrecyContract.maskPasswords`. That has already leaked —
 * sibling routes where one masked and the other did not —, and it will still be able to
 * leak: the new route that forgets breaks nothing, it just answers with the bcrypt
 * hash inside.
 *
 * Inverting the default (masking on every `RowService` read) would corrupt the
 * read-modify-write paths, in which the read row is written back: the
 * mask would become the value. So what this hook does is the opposite and cheaper:
 * **it makes the leak loud**. In tests it brings down the request, and the e2e
 * points to the exact route; in production it records and lets the response go on,
 * because breaking a route in production because of a log would be worse.
 */
export abstract class SecretLeakHookContract {
  /**
   * `preSerialization`: the payload is still an object.
   *
   * Returns a `Promise` because Fastify's hook runner only advances the chain
   * when the return is a thenable — see `SecretLeakHookService.handle`.
   */
  abstract handle(request: FastifyRequest, payload: unknown): Promise<unknown>

  /**
   * `onSend`: the body the handler already sent serialized (CSV, JSON as a
   * string), which `preSerialization` does not go through.
   */
  abstract handleSent(
    request: FastifyRequest,
    reply: FastifyReply,
    payload: unknown,
  ): Promise<unknown>
}
