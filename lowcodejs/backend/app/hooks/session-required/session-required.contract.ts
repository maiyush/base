import type { FastifyRequest, RouteOptions } from 'fastify'

/**
 * Deny by default (`backend.md` §4.10): a route without `config: PUBLIC_ROUTE`
 * (`#core/controllers`) only goes on with a session. The route guard
 * (`AuthenticationMiddleware`, `AiAccessMiddleware`) runs in `onRequest` and
 * fills `request.actor`; this hook comes after, in `preParsing`, and refuses
 * the route that forgot the guard. The body is not even read.
 *
 * Returns the refusal as a fact; the 401 `AUTHENTICATION_REQUIRED` is built where
 * the hook is registered (`start/kernel.ts`, `backend.md` §5.3).
 */
export type SessionRequiredRefusal = {
  readonly code: 'AUTHENTICATION_REQUIRED'
}

export abstract class SessionRequiredHookContract {
  /** Global `preParsing`: the refusal, or `null` when the request goes on. */
  abstract handle(request: FastifyRequest): SessionRequiredRefusal | null

  /**
   * `onRoute`: a route the kernel and the plugins register outside the controllers
   * and whose access another guard decides (documentation through `docs-guard`,
   * preflight through CORS) gets the public mark here, with the reason.
   */
  abstract markKernelRoute(route: RouteOptions): void
}
