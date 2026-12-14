import { AccountProfileConfirmEmailValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AccountProfileConfirmEmailUseCase from './confirm-email.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Confirmar a troca de email',
    description:
      'Conclui a troca de email com o código do link enviado ao novo endereço: o email pendente vira o de acesso, o link vale uma vez e as sessões abertas caem (é preciso entrar de novo). Retorna 204 sem corpo',
  },
})

@Controller({
  route: 'profile',
})
export default class AccountProfileConfirmEmailController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AccountProfileConfirmEmailUseCase = getInstanceByToken(
      AccountProfileConfirmEmailUseCase,
    ),
  ) {}

  @POST({
    url: '/confirm-email',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        RateLimitMiddleware.hook(LIMITER.accountUpdate),
      ],
      schema: SCHEMAS['POST /profile/confirm-email'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AccountProfileConfirmEmailValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
