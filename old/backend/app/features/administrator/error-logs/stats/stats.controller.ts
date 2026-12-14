import { ROLE, AdministratorErrorLogStatsValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorErrorLogStatsUseCase from './stats.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Totais do histórico de erros',
    description:
      'Retorna o total de registros, os de hoje e a divisão entre erros do servidor (5xx) e do cliente (4xx), com os mesmos filtros da listagem paginada',
  },
})

@Controller({
  route: '/error-logs',
})
export default class AdministratorErrorLogStatsController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorErrorLogStatsUseCase = getInstanceByToken(
      AdministratorErrorLogStatsUseCase,
    ),
  ) {}

  @GET({
    url: '/stats',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        // The same yardstick as `paginated`: the cards summarize the same listing.
        RoleMiddleware.hook([ROLE.MASTER, ROLE.ADMINISTRATOR]),
      ],
      schema: SCHEMAS['GET /error-logs/stats'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof AdministratorErrorLogStatsValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const query = request.query

    const result = await this.useCase.execute({
      ...query,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
