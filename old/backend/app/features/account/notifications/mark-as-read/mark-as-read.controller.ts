import { AccountNotificationMarkAsReadValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AccountNotificationMarkAsReadUseCase from './mark-as-read.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Marcar notificação como lida',
    description:
      'Marca uma notificação do usuário autenticado como lida. Emite evento via WebSocket para o usuário.',
  },
})

@Controller({
  route: '/notifications',
})
export default class AccountNotificationMarkAsReadController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AccountNotificationMarkAsReadUseCase = getInstanceByToken(
      AccountNotificationMarkAsReadUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:_id/read',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['PATCH /notifications/{_id}/read'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AccountNotificationMarkAsReadValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
