import {
  AuthenticationSessionValidateCodeValidator,
  SESSION_SCOPE,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { UserPresenter } from '#features/_shared.user-response'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import SessionService from '#services/session/session.service'
import { LIMITER } from '#start/limiter'

import AuthenticationSessionValidateCodeUseCase from './validate-code.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Validar código de recuperação de senha',
    description:
      'Valida um código de recuperação de senha. Em caso de sucesso, marca o token como utilizado, define os cookies httpOnly accessToken e refreshToken de uma sessão restrita à troca de senha (efeito colateral) e retorna o usuário associado. Rota pública',
  },
})

@Controller({
  route: 'authentication',
})
export default class AuthenticationSessionValidateCodeController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly session: SessionService,
    private readonly useCase: AuthenticationSessionValidateCodeUseCase = getInstanceByToken(
      AuthenticationSessionValidateCodeUseCase,
    ),
  ) {}

  @POST({
    url: '/recovery/validate-code',
    options: {
      config: PUBLIC_ROUTE,
      // A second barrier, per request. The first is the use-case's per-account
      // counter, which survives asking for a new code; this one contains the
      // flood before the database is queried.
      //
      // Ten, and not five: the account quota is what decides how many guesses count, and
      // a route ceiling tighter than it would mask the right answer.
      preHandler: [RateLimitMiddleware.hook(LIMITER.recoveryValidateCode)],
      schema: SCHEMAS['POST /authentication/recovery/validate-code'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AuthenticationSessionValidateCodeValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    // Recovery scope, and not a full session: getting the recovery code right
    // proves access to the inbox, and what that authorizes is
    // finishing the password change. While the pair came out without a scope, whoever had
    // the code in hand got 24 hours of access to the whole account without ever
    // knowing the password.
    const tokens = await this.session.createTokens(
      result.value.user,
      response,
      { scope: SESSION_SCOPE.PASSWORD_RECOVERY },
    )

    this.session.setActiveSession(response, result.value.user._id.toString(), {
      ...tokens,
    })

    // `sessionVersion` is the revocation counter: it has nothing to do on an
    // anonymous route.
    const { sessionVersion: _sessionVersion, ...user } = UserPresenter.response(
      result.value.user,
    )

    return response.status(200).send({ user })
  }
}
