import { ROLE, AdministratorAuditLogStatsValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorAuditLogStatsUseCase from './stats.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Totais do histórico de auditoria',
    description:
      'Retorna o total de registros, os criados hoje e a contagem por ação, com os mesmos filtros da listagem paginada',
  },
})

@Controller({
  route: '/logs',
})
export default class AdministratorAuditLogStatsController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorAuditLogStatsUseCase = getInstanceByToken(
      AdministratorAuditLogStatsUseCase,
    ),
  ) {}

  @GET({
    url: '/stats',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        // The same yardstick as `paginated`: the cards summarize the same listing.
        RoleMiddleware.hook([ROLE.MASTER, ROLE.ADMINISTRATOR]),
      ],
      schema: SCHEMAS['GET /logs/stats'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof AdministratorAuditLogStatsValidator>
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
