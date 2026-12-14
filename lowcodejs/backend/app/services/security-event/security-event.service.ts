import type { FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import { logger } from '#core/logger'

import type {
  SecurityEvent,
  SecurityEventDetail,
} from './security-event.contract'
import { SecurityEventContract } from './security-event.contract'

@Service()
export default class SecurityEventService implements SecurityEventContract {
  record(
    request: FastifyRequest,
    event: SecurityEvent,
    detail: SecurityEventDetail = {},
  ): void {
    logger.warn(
      {
        ...detail,
        event,
        requestId: request.id,
        actorId: request.actor?.id ?? null,
        method: request.method,
        route: request.routeOptions.url ?? null,
      },
      `[security > ${event}]`,
    )
  }
}
