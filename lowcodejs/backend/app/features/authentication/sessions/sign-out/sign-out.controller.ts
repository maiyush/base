import { AuthenticationSessionSignOutValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'
import SessionService from '#services/session/session.service'
import { SocketAuthContract } from '#services/socket-auth/socket-auth.contract'

import AuthenticationSessionSignOutUseCase from './sign-out.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Logout do usuário',
    description:
      'Realiza o logout da conta atual ou de todas as contas autenticadas. Requer token de acesso válido',
  },
})

@Controller({
  route: 'authentication',
})
export default class AuthenticationSessionSignOutController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly session: SessionService,
    private readonly sockets: SocketAuthContract,
    private readonly useCase: AuthenticationSessionSignOutUseCase = getInstanceByToken(
      AuthenticationSessionSignOutUseCase,
    ),
  ) {}

  @POST({
    url: '/sign-out',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
      ],
      schema: SCHEMAS['POST /authentication/sign-out'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AuthenticationSessionSignOutValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { all } = request.body
    const t = this.i18n.translator(request.locale)
    const sessions = this.session.readAccountSessions(request)

    // The tokens of whoever is leaving stop being valid now, not when they expire.
    await this.session.revokeActiveSession(request)
    // The handshake runs once: what is open keeps receiving events until the
    // sockets are ended (`backend-fastify.md` §13 item 1).
    this.sockets.disconnectUser(AuthenticationMiddleware.actor(request).id)

    if (all || Object.keys(sessions).length === 0) {
      // The stored refresh tokens leave the browser now: spent, so a copy of
      // one cannot be swapped for a new session after "sign out of all".
      const accounts = await this.session.verifyAccountSessions(
        request,
        sessions,
      )
      for (const account of accounts) {
        await this.session.revokeRefreshToken(account.payload)
      }

      this.session.clearAllSessions(response)

      return response.status(200).send({
        message: t('user.sign_out_success'),
        activeAccountId: null,
      })
    }

    // Promotes the next valid inactive account to active (generates a new access token).
    const result = await this.useCase.execute({
      accounts: await this.session.verifyAccountSessions(request, sessions),
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const { next } = result.value
    if (next) {
      // The scope comes from the stored refresh: promoting a password recovery
      // session cannot give it back as full.
      const tokens = await this.session.createTokens(next.user, response, {
        scope: next.account.payload.scope,
      })

      // Whoever was active has just left: `enterAccount` would keep them back
      // in the map. Here the map comes out without them and without the promoted account.
      this.session.syncAccounts({
        response,
        sessions: result.value.sessions,
        activeAccountId: next.account.accountId,
      })
      this.session.setActiveSession(response, next.account.accountId, tokens)

      return response.status(200).send({
        message: t('user.sign_out_success'),
        activeAccountId: next.account.accountId,
      })
    }

    // No valid inactive session left: ends everything.
    this.session.clearAllSessions(response)

    return response.status(200).send({
      message: t('user.sign_out_success'),
      activeAccountId: null,
    })
  }
}
