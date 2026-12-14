import type { FastifyRequest, RouteOptions } from 'fastify'
import { Service } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { DOCS_PATHS } from '#hooks/docs-guard/docs-guard.contract'

import {
  SessionRequiredHookContract,
  type SessionRequiredRefusal,
} from './session-required.contract'

@Service()
export default class SessionRequiredHookService implements SessionRequiredHookContract {
  handle(request: FastifyRequest): SessionRequiredRefusal | null {
    // An unmatched route answers 404 through `setNotFoundHandler`.
    if (request.is404) return null
    if (request.routeOptions.config.public === true) return null
    if (request.actor) return null

    return { code: 'AUTHENTICATION_REQUIRED' }
  }

  markKernelRoute(route: RouteOptions): void {
    if (!this.decidedElsewhere(route)) return
    route.config = { ...route.config, ...PUBLIC_ROUTE }
  }

  private decidedElsewhere(route: RouteOptions): boolean {
    // Preflight: `@fastify/cors` answers in `onRequest`, without a session.
    const methods = [route.method].flat()
    if (methods.length === 1 && methods[0] === 'OPTIONS') return true
    // Documentation: `docs-guard` only allows MASTER and answers 404 to the rest.
    return DOCS_PATHS.some(
      (docs) => route.url === docs || route.url.startsWith(`${docs}/`),
    )
  }
}
