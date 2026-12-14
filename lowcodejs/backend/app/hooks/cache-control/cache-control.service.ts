import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import CookieService from '#services/cookie/cookie.service'
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '#services/session/session.service'

@Service()
export default class CacheControlHookService {
  constructor(private readonly cookies: CookieService) {}

  handle(request: FastifyRequest, response: FastifyReply): void {
    if (!this.carriesSession(request)) return

    response.header('Cache-Control', 'private, no-store')
  }

  private carriesSession(request: FastifyRequest): boolean {
    return Boolean(
      request.headers.authorization ||
      this.cookies.read(request, ACCESS_TOKEN_COOKIE) ||
      this.cookies.read(request, REFRESH_TOKEN_COOKIE),
    )
  }
}
