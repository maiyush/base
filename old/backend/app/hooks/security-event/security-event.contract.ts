import type { FastifyReply, FastifyRequest } from 'fastify'

/**
 * Security events read from the response, in a single place (`backend.md`
 * §5.5): failed login (401 on sign-in), authorization denial (every 403, whether it comes
 * from the middleware, the policy or the use-case) and a password or role change (2xx
 * on the routes that change them). The 429 is recorded by the limit guard, which knows
 * the rule. That way no new route forgets the line.
 */
export abstract class SecurityEventHookContract {
  /**
   * `onSend`: the final status is already decided and the line goes out before the
   * response reaches the client. Returns the payload intact.
   */
  abstract handle(
    request: FastifyRequest,
    response: FastifyReply,
    payload: unknown,
  ): Promise<unknown>
}
