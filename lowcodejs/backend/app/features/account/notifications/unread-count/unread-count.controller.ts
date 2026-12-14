import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AccountNotificationUnreadCountUseCase from './unread-count.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Contar notificações não lidas',
    description:
      'Retorna a quantidade de notificações não lidas do usuário autenticado.',
  },
})

@Controller({
  route: '/notifications',
})
export default class AccountNotificationUnreadCountController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AccountNotificationUnreadCountUseCase = getInstanceByToken(
      AccountNotificationUnreadCountUseCase,
    ),
  ) {}

  @GET({
    url: '/unread-count',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['GET /notifications/unread-count'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
