import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AccountNotificationMarkAllAsReadUseCase from './mark-all-as-read.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Marcar todas as notificações como lidas',
    description:
      'Marca todas as notificações não lidas do usuário autenticado como lidas. Emite evento via WebSocket para o usuário.',
  },
})

@Controller({
  route: '/notifications',
})
export default class AccountNotificationMarkAllAsReadController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AccountNotificationMarkAllAsReadUseCase = getInstanceByToken(
      AccountNotificationMarkAllAsReadUseCase,
    ),
  ) {}

  @PATCH({
    url: '/read-all',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['PATCH /notifications/read-all'],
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
