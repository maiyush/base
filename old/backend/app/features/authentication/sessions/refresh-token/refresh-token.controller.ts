import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import HTTPException from '#exceptions/http.exception'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'
import SessionService from '#services/session/session.service'
import { REFRESH_TOKEN_COOKIE } from '#services/session/session.service'
import { LIMITER } from '#start/limiter'

import AuthenticationSessionRefreshTokenUseCase from './refresh-token.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Renovar tokens de autenticação',
    description:
      'Renova os tokens de acesso e refresh a partir do cookie refreshToken. A autenticação se dá pela posse do refresh token (não pelo access token). Em caso de sucesso, define os cookies httpOnly accessToken e refreshToken (efeito colateral) e retorna 204 sem corpo. Rota pública',
  },
})

@Controller({
  route: 'authentication',
})
export default class AuthenticationSessionRefreshTokenController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly session: SessionService,
    private readonly useCase: AuthenticationSessionRefreshTokenUseCase = getInstanceByToken(
      AuthenticationSessionRefreshTokenUseCase,
    ),
  ) {}

  @POST({
    url: '/refresh-token',
    options: {
      config: PUBLIC_ROUTE,
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: true,
        }),
        RateLimitMiddleware.hook(LIMITER.sessionRefresh),
      ],
      schema: SCHEMAS['POST /authentication/refresh-token'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const t = this.i18n.translator(request.locale)
    try {
      const refreshToken = this.session.getRequestCookie(
        request,
        REFRESH_TOKEN_COOKIE,
      )

      if (!refreshToken) {
        return this.http.sendError(
          response,
          HTTPException.Unauthorized(
            t('user.missing_refresh_token'),
            'MISSING_REFRESH_TOKEN',
          ),
        )
      }

      // With an active account marked, the refresh must be its own; without a mark, any
      // valid refresh will do.
      const refreshTokenDecoded = await this.session.verifyRefreshToken(
        request,
        refreshToken,
        this.session.getActiveAccountId(request),
      )

      if (!refreshTokenDecoded) {
        return this.http.sendError(
          response,
          HTTPException.Unauthorized(
            t('user.invalid_refresh_token'),
            'INVALID_REFRESH_TOKEN',
          ),
        )
      }

      // Rotation: the presented refresh dies here, and the pair issued below
      // carries a new `jti`. While the token was not spent, a stolen
      // copy was valid for the whole seven days in parallel with the owner's.
      const isFirstUse =
        await this.session.consumeRefreshToken(refreshTokenDecoded)

      if (!isFirstUse) {
        // Reuse: someone has a copy. There is no way to know which of the two ends is
        // the owner, so both fall — the session generation goes up and every token already
        // issued for the account stops being valid.
        await this.session.revokeSessionFamily(refreshTokenDecoded.sub)
        this.session.clearAllSessions(response)

        return this.http.sendError(
          response,
          HTTPException.Unauthorized(
            t('user.session_revoked_token_reuse'),
            'SESSION_REVOKED',
          ),
        )
      }

      const result = await this.useCase.execute({
        _id: refreshTokenDecoded.sub,
        sessionVersion: refreshTokenDecoded.sessionVersion,
        locale: request.locale,
      })

      if (result.isLeft()) return this.http.sendError(response, result.value)

      // The scope of the new pair is that of the presented refresh. Always reissuing as a
      // full session would get around the restriction: it was enough for the
      // recovery session to call this route once to leave here with access to the
      // whole account.
      const tokens = await this.session.createTokens(result.value, response, {
        scope: refreshTokenDecoded.scope,
      })

      this.session.setActiveSession(response, refreshTokenDecoded.sub, {
        ...tokens,
      })

      return response.status(204).send()
    } catch (_error) {
      return this.http.sendError(
        response,
        HTTPException.Unauthorized(
          t('user.invalid_refresh_token'),
          'INVALID_REFRESH_TOKEN',
        ),
      )
    }
  }
}
