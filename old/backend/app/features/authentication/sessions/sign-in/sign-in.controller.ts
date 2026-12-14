import { AuthenticationSessionSignInValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'
import SessionService from '#services/session/session.service'
import { MAX_AUTH_ACCOUNTS } from '#services/session/session.service'
import { LIMITER } from '#start/limiter'

import AuthenticationSessionSignInUseCase from './sign-in.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Autenticar usuário (login)',
    description:
      'Autentica um usuário com email e senha. Em caso de sucesso, define os cookies httpOnly accessToken e refreshToken (efeito colateral) e retorna 204 sem corpo. Rota pública',
  },
})

@Controller({
  route: 'authentication',
})
export default class AuthenticationSessionSignInController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly session: SessionService,
    private readonly useCase: AuthenticationSessionSignInUseCase = getInstanceByToken(
      AuthenticationSessionSignInUseCase,
    ),
  ) {}

  @POST({
    url: '/sign-in',
    options: {
      config: PUBLIC_ROUTE,
      // A double key, IP and account (`backend.md` §4.10): by IP only, whoever has
      // many IPs passes; by account only, one IP tests a common password against
      // thousands of e-mails. `preHandler`, and not `onRequest`: the account key
      // reads the e-mail, and in `onRequest` the body has not been parsed yet. A right
      // login does not spend quota (`penalize`), and Redis down denies.
      preHandler: [
        RateLimitMiddleware.hook(LIMITER.signInIp),
        RateLimitMiddleware.hook(LIMITER.signInAccount),
      ],
      schema: SCHEMAS['POST /authentication/sign-in'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AuthenticationSessionSignInValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)
    const payload = request.body
    const result = await this.useCase.execute({
      ...payload,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const accountId = result.value._id.toString()

    const knownIds = this.session.listAccountIds(request)

    if (!knownIds.includes(accountId) && knownIds.length >= MAX_AUTH_ACCOUNTS) {
      return this.http.sendError(
        response,
        HTTPException.Conflict(
          t('user.multi_account_limit_reached'),
          'MULTI_ACCOUNT_LIMIT_REACHED',
        ),
      )
    }

    // The tokens only after the limit: issued before, the 409 came out with a
    // valid pair already created for a session the response said it refused.
    const tokens = await this.session.createTokens(result.value, response)

    // The account that was active (of another user) is preserved as inactive —
    // the whole transition lives in `SessionService`.
    this.session.enterAccount({ request, response, accountId, tokens })

    return response.status(204).send()
  }
}
