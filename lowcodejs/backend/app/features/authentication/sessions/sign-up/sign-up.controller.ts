import { AuthenticationSessionSignUpValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AuthenticationSessionSignUpUseCase from './sign-up.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Registrar novo usuário (cadastro)',
    description:
      'Cria uma nova conta de usuário com nome, email e senha (grupo REGISTERED) e enfileira um email de boas-vindas (efeito colateral). Retorna 204 sem corpo. Rota pública',
  },
})

@Controller({
  route: 'authentication',
})
export default class AuthenticationSessionSignUpController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AuthenticationSessionSignUpUseCase = getInstanceByToken(
      AuthenticationSessionSignUpUseCase,
    ),
  ) {}

  @POST({
    url: '/sign-up',
    options: {
      config: PUBLIC_ROUTE,
      // Sign-up is free, and each created account becomes a table and a script that
      // runs on the server: without a quota, a single IP fills the installation.
      onRequest: [RateLimitMiddleware.hook(LIMITER.signUp)],
      schema: SCHEMAS['POST /authentication/sign-up'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AuthenticationSessionSignUpValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const payload = request.body
    const result = await this.useCase.execute({
      ...payload,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
