import { AuthenticationSessionRequestCodeValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AuthenticationSessionRequestCodeUseCase from './request-code.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Solicitar código de recuperação de senha',
    description:
      'Gera um código de recuperação de senha e o enfileira para envio por email ao endereço informado (efeito colateral). Retorna 204 sem corpo. Rota pública',
  },
})

@Controller({
  route: 'authentication',
})
export default class AuthenticationSessionRequestCodeController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AuthenticationSessionRequestCodeUseCase = getInstanceByToken(
      AuthenticationSessionRequestCodeUseCase,
    ),
  ) {}

  @POST({
    url: '/recovery/request-code',
    options: {
      config: PUBLIC_ROUTE,
      // Each call fires an e-mail to the given address: without a quota, the
      // anonymous route is a spam cannon aimed at any mailbox. Without
      // `penalize` on purpose — here the successful call is the abuse.
      //
      // `preHandler`, and not `onRequest`: the key carries the e-mail from the body.
      preHandler: [RateLimitMiddleware.hook(LIMITER.recoveryRequestCode)],
      schema: SCHEMAS['POST /authentication/recovery/request-code'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AuthenticationSessionRequestCodeValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
