import type {
  FastifyReply,
  FastifyRequest,
  HookHandlerDoneFunction,
} from 'fastify'
import { Service } from 'fastify-decorators'

import { Origins } from '#core/origin'
import { ResponseEnvelope } from '#core/response'
import CookieService from '#services/cookie/cookie.service'
import I18nService from '#services/i18n/i18n.service'
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '#services/session/session.service'

const WRITE_METHODS: ReadonlySet<string> = new Set([
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
])

/**
 * Session upkeep the frontend's SSR server calls from Node, cookie forwarded
 * and no `Origin`: renewing the session changes no data, and a forged renewal
 * hands the forger nothing (the new tokens go back in cookies it cannot read).
 */
const SESSION_UPKEEP_ROUTES: ReadonlySet<string> = new Set([
  '/authentication/refresh-token',
])

/**
 * The write needs to prove it was born from a page of the app (TASKS 1.17,
 * `backend.md` §4.10):
 *
 * - `Origin` present: only the one in the CORS allowlist passes, whatever the
 *   content-type. The simple ones (multipart, form-urlencoded) skip the preflight
 *   and, with the `sameSite: 'none'` cookie of own-domain installations, are
 *   the condition of a CSRF; the others were refused by the CORS callback with
 *   an `Error` that became 500, and the refusal comes out of here, with 403.
 * - `Origin` missing **with a session cookie**: only passes with `Sec-Fetch-Site:
 *   same-origin|same-site`. It is the credential the browser sends on its own that the
 *   CSRF forges; without proof of origin, it does not authorize a write.
 * - `Origin` missing **without a session cookie** (MCP, token integration,
 *   Postman): passes. There is no ambient credential to forge.
 */
@Service()
export default class CsrfOriginHookService {
  constructor(
    private readonly cookies: CookieService,
    private readonly i18n: I18nService,
  ) {}

  handle(
    request: FastifyRequest,
    response: FastifyReply,
    done: HookHandlerDoneFunction,
  ): void | FastifyReply {
    if (!WRITE_METHODS.has(request.method)) return done()

    const origin = request.headers.origin
    if (origin) {
      if (Origins.isAllowedOrigin(origin)) return done()
      return this.refuse(request, response)
    }

    if (!this.carriesSession(request)) return done()

    const site = request.headers['sec-fetch-site']
    if (site === 'same-origin' || site === 'same-site') return done()

    if (SESSION_UPKEEP_ROUTES.has(request.routeOptions.url ?? '')) return done()

    return this.refuse(request, response)
  }

  /** The cookie the browser sends on its own: what a CSRF rides on. */
  private carriesSession(request: FastifyRequest): boolean {
    return Boolean(
      this.cookies.read(request, ACCESS_TOKEN_COOKIE) ||
      this.cookies.read(request, REFRESH_TOKEN_COOKIE),
    )
  }

  private refuse(
    request: FastifyRequest,
    response: FastifyReply,
  ): FastifyReply {
    return ResponseEnvelope.sendError(
      response,
      403,
      this.i18n.t(request.locale, 'http.origin_not_allowed'),
      'FORBIDDEN',
    )
  }
}
