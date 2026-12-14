import type { FastifyReply, FastifyRequest } from 'fastify'
import { Service } from 'fastify-decorators'

import { ResponseEnvelope } from '#core/response'
import I18nService from '#services/i18n/i18n.service'
import SessionService from '#services/session/session.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

import { DOCS_PATHS, DocsGuardHookContract } from './docs-guard.contract'

@Service()
export default class DocsGuardHookService implements DocsGuardHookContract {
  constructor(
    private readonly session: SessionService,
    private readonly userGroupAuthority: UserGroupAuthorityService,
    private readonly i18n: I18nService,
  ) {}

  async handle(
    request: FastifyRequest,
    response: FastifyReply,
  ): Promise<void | FastifyReply> {
    // The matched route pattern, and not the raw `request.url`: the router decodes the
    // path before matching, so `/openapi%2Ejson` and `/%64ocumentation` reached
    // the document without this guard recognizing them. Routing happens before
    // `onRequest` (https://fastify.dev/docs/latest/Reference/Lifecycle/).
    const [urlPath = ''] = request.url.split('?')
    const path = request.routeOptions.url ?? urlPath
    const isDocs = DOCS_PATHS.some(
      (docs) => path === docs || path.startsWith(`${docs}/`),
    )
    if (!isDocs) return

    const user = await this.session.userFromAccessCookie(request)
    if (user && (await this.userGroupAuthority.isMaster(user))) return

    return ResponseEnvelope.sendError(
      response,
      404,
      this.i18n.t(request.locale, 'http.route_not_found'),
      'ROUTE_NOT_FOUND',
    )
  }
}
