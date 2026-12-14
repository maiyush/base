import type { FastifyRequest } from 'fastify'

/**
 * Global `onRequest` hook: resolves the request workspace through the
 * `X-Workspace` header, attaches it to `request.workspace` and pins the scope plane.
 *
 * It runs **before** the authentication middleware (a kernel global hook precedes the
 * route `onRequest`), and that is why the membership is checked **here**: the
 * middleware is per route, the scope is global, and a route without the middleware received the
 * plane chosen by the header without anyone checking anything. `resolve` resolves the
 * cookie session on its own to decide. An anonymous request with the header
 * keeps getting in: it is the environment's public surface.
 *
 * There are **two** methods, and the split is not organizational: `enterWith` pins the
 * store in the current async context, so it only reaches the handler if it runs
 * **before the first `await`** of the hook chain. Resolving the workspace requires
 * going to the database; done in the same method, `enterWith` would fall after the `await`,
 * in a child context, and the Fastify runner would resume with no store at all; every
 * endpoint that touched a scoped model died with "Escopo ausente".
 */
/**
 * Why the hook refused the request. A fact, and not an `HTTPException`: the status and the
 * message are built where the hook is registered (`start/kernel.ts`,
 * `backend.md` §5.3).
 *
 * - `AUTHENTICATION_REQUIRED`: a non-existent environment asked for by an anonymous one on a
 *   route that requires a session; the same 401 as an existing slug, so the header does not
 *   enumerate environments.
 * - `WORKSPACE_NOT_FOUND`: the environment does not exist (or is archived).
 * - `NOT_A_WORKSPACE_MEMBER`: whoever has a session does not take part in the environment.
 */
export type WorkspaceHookRefusal = {
  readonly code:
    'AUTHENTICATION_REQUIRED' | 'WORKSPACE_NOT_FOUND' | 'NOT_A_WORKSPACE_MEMBER'
}

export abstract class WorkspaceHookContract {
  /**
   * Reads the header, looks up the `Workspace`, checks the participation of whoever has a
   * session and attaches. It does **not** touch the scope. Returns the refusal, or `null`
   * when the request goes on.
   */
  abstract resolve(
    request: FastifyRequest,
  ): Promise<WorkspaceHookRefusal | null>

  /**
   * Pins the request plane. **Synchronous on purpose**: making this `async` (or
   * returning a promise) recreates the defect above, because `enterWith` would stop
   * running in the context from which Fastify continues.
   */
  abstract enter(request: FastifyRequest): void
}
