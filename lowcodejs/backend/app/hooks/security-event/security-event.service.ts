import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import {
  SECURITY_EVENT,
  SecurityEventContract,
  type SecurityEvent,
} from '#services/security-event/security-event.contract'

import { SecurityEventHookContract } from './security-event.contract'

/** What a successful write on the route changed, read from the body keys only. */
type ChangeReader = (body: Readonly<Record<string, unknown>>) => SecurityEvent[]

/**
 * Successful writes that change a credential or an authority, by
 * `METHOD route-pattern`. Only the presence of a key is read, never its value.
 */
const CHANGES_BY_ROUTE: Readonly<Record<string, ChangeReader>> = {
  'PUT /authentication/recovery/update-password': () => [
    SECURITY_EVENT.PASSWORD_CHANGED,
  ],
  'PUT /profile': (body) => {
    if (body.allowPasswordChange === true)
      return [SECURITY_EVENT.PASSWORD_CHANGED]
    return []
  },
  'PATCH /users/:_id': (body) => {
    const events: SecurityEvent[] = []
    if ('password' in body) events.push(SECURITY_EVENT.PASSWORD_CHANGED)
    if ('group' in body || 'groups' in body)
      events.push(SECURITY_EVENT.ROLE_CHANGED)
    return events
  },
  'PATCH /user-group/:_id': () => [SECURITY_EVENT.ROLE_CHANGED],
  'PUT /workspaces/:_id/members/:userId': () => [SECURITY_EVENT.ROLE_CHANGED],
}

const SIGN_IN_ROUTE = 'POST /authentication/sign-in'

@Service()
export default class SecurityEventHookService implements SecurityEventHookContract {
  constructor(private readonly securityEvent: SecurityEventContract) {}

  async handle(
    request: FastifyRequest,
    response: FastifyReply,
    payload: unknown,
  ): Promise<unknown> {
    this.inspect(request, response.statusCode)
    return payload
  }

  private inspect(request: FastifyRequest, status: number): void {
    const route = `${request.method} ${request.routeOptions.url ?? ''}`

    if (route === SIGN_IN_ROUTE && status === 401) {
      this.securityEvent.record(request, SECURITY_EVENT.LOGIN_FAILED, {
        status,
      })
      return
    }

    if (status === 403) {
      this.securityEvent.record(request, SECURITY_EVENT.POLICY_DENIED, {
        status,
      })
      return
    }

    if (status < 200 || status >= 300) return

    const changes = CHANGES_BY_ROUTE[route]
    if (!changes) return

    const target = this.targetOf(request.params)
    for (const event of changes(this.bodyOf(request.body))) {
      this.securityEvent.record(request, event, { status, target })
    }
  }

  /** The id the change was made on (user, group), from the route params. */
  private targetOf(params: unknown): string | null {
    if (typeof params !== 'object' || params === null) return null
    for (const key of ['userId', '_id']) {
      const value: unknown = Reflect.get(params, key)
      if (typeof value === 'string') return value
    }
    return null
  }

  private bodyOf(body: unknown): Readonly<Record<string, unknown>> {
    if (typeof body !== 'object' || body === null || Array.isArray(body))
      return {}
    return Object.fromEntries(Object.entries(body))
  }
}
