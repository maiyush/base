import { AccountNotificationPaginateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AccountNotificationPaginateUseCase from './paginate.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Retorna as notificações do usuário autenticado, com filtro opcional por não lidas.',
  },
})

@Controller({
  route: '/notifications',
})
export default class AccountNotificationPaginateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AccountNotificationPaginateUseCase = getInstanceByToken(
      AccountNotificationPaginateUseCase,
    ),
  ) {}

  @GET({
    url: '/paginated',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['GET /notifications/paginated'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof AccountNotificationPaginateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const query = request.query

    const result = await this.useCase.execute({
      ...query,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
