import type { FastifyReply, FastifyRequest } from 'fastify'

/**
 * The API reference only exists for whoever administers the installation.
 *
 * `/openapi.json` and `/documentation` describe the whole surface: each route,
 * each parameter, each body shape. Served open, it is the map that spares
 * the attacker the expensive part of the work.
 *
 * The response is **404**, and not 403: 403 confirms the document exists there. Whoever
 * cannot see it does not need to know there is something to see.
 *
 * Authority comes from the group, and not from the token `role` -- the `role` in the JWT survives
 * only for compatibility, and the owner of the answer is `isMaster`.
 */
/** The documentation routes: the OpenAPI JSON and the Scalar page. */
export const DOCS_PATHS = ['/openapi.json', '/documentation'] as const

export abstract class DocsGuardHookContract {
  /**
   * `onRequest` in the `async` style: returns the reply when it answers, so
   * Fastify does not execute the request twice
   * (https://fastify.dev/docs/latest/Reference/Hooks/).
   */
  abstract handle(
    request: FastifyRequest,
    response: FastifyReply,
  ): Promise<void | FastifyReply>
}
