import { AuthenticationSessionSwitchAccountValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'
import SessionService from '#services/session/session.service'
import { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'

import AuthenticationSessionSwitchAccountUseCase from './switch-account.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Trocar conta ativa',
    description:
      'Define qual conta autenticada deve ser usada nas próximas requisições.',
  },
})

@Controller({
  route: 'authentication',
})
export default class AuthenticationSessionSwitchAccountController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly session: SessionService,
    private readonly sockets: SocketAuthContract,
    private readonly useCase: AuthenticationSessionSwitchAccountUseCase = getInstanceByToken(
      AuthenticationSessionSwitchAccountUseCase,
    ),
  ) {}

  @POST({
    url: '/switch-account',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
      ],
      schema: SCHEMAS['POST /authentication/switch-account'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AuthenticationSessionSwitchAccountValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)
    const { accountId } = request.body
    const currentActiveId = this.session.getActiveAccountId(request)

    if (accountId === currentActiveId) {
      return response.status(200).send({ activeAccountId: accountId })
    }

    const sessions = this.session.readAccountSessions(request)
    const targetRefreshToken = sessions[accountId]

    if (!targetRefreshToken) {
      return this.http.sendError(
        response,
        HTTPException.Unauthorized(
          t('user.auth_account_not_found'),
          'AUTH_ACCOUNT_NOT_FOUND',
        ),
      )
    }

    const [account] = await this.session.verifyAccountSessions(request, {
      [accountId]: targetRefreshToken,
    })

    if (!account) {
      this.session.dropInactiveAccount({ request, response, accountId })

      return this.http.sendError(
        response,
        HTTPException.Unauthorized(
          t('user.invalid_refresh_token'),
          'INVALID_REFRESH_TOKEN',
        ),
      )
    }

    const result = await this.useCase.execute({
      account,
      locale: request.locale,
    })

    // A session that is no longer valid (new generation, account deactivated or removed)
    // leaves the browser along with the refusal; an internal error does not bring down the session.
    if (result.isLeft()) {
      if (result.value.status === 401) {
        this.session.dropInactiveAccount({ request, response, accountId })
      }
      return this.http.sendError(response, result.value)
    }

    // The scope of the kept refresh travels along: a password recovery
    // session does not become a full session just by switching accounts.
    const tokens = await this.session.createTokens(result.value, response, {
      scope: account.payload.scope,
    })

    // The target stops being inactive; the current active account becomes inactive.
    this.session.enterAccount({ request, response, accountId, tokens })
    // The sockets of the account that just stopped being active still carry its
    // identity: they end, and the app reconnects with the new session
    // (`backend-fastify.md` §13 item 1).
    this.sockets.disconnectUser(AuthenticationMiddleware.actor(request).id)

    return response.status(200).send({ activeAccountId: accountId })
  }
}
