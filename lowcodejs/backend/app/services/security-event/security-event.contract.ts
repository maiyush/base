import type { FastifyRequest } from 'fastify'

/** The security events with a stable log line (`backend.md` §5.5). */
export const SECURITY_EVENT = {
  LOGIN_FAILED: 'login-failed',
  RATE_LIMIT: 'rate-limit',
  POLICY_DENIED: 'policy-denied',
  PASSWORD_CHANGED: 'password-changed',
  ROLE_CHANGED: 'role-changed',
} as const

export type SecurityEvent = (typeof SECURITY_EVENT)[keyof typeof SECURITY_EVENT]

/** Identifiers only: ids, route, counters. Never e-mail, name or document. */
export type SecurityEventDetail = Readonly<
  Record<string, string | number | null>
>

/**
 * A security event on its own stable line:
 * `[security > <evento>]` at `warn`, with the request id and the actor id
 * (`null` without a session), no PII (`backend.md` §5.5). It is the line the project
 * alert looks for; the format does not change per route.
 */
export abstract class SecurityEventContract {
  abstract record(
    request: FastifyRequest,
    event: SecurityEvent,
    detail?: SecurityEventDetail,
  ): void
}
