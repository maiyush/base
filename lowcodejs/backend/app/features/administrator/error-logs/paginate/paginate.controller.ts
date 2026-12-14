import { ROLE, AdministratorErrorLogPaginateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorErrorLogPaginateUseCase from './paginate.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Lista os erros capturados pelo hook de resposta, com filtro por status, período e estado de resolução',
  },
})

@Controller({
  route: '/error-logs',
})
export default class AdministratorErrorLogPaginateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorErrorLogPaginateUseCase = getInstanceByToken(
      AdministratorErrorLogPaginateUseCase,
    ),
  ) {}

  @GET({
    url: '/paginated',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER, ROLE.ADMINISTRATOR]),
      ],
      schema: SCHEMAS['GET /error-logs/paginated'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof AdministratorErrorLogPaginateValidator>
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
