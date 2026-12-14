import { WorkspaceTablePaginateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTablePaginateUseCase from './paginate.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Retorna uma lista paginada de tabelas com busca, filtros e ordenação opcionais. Apenas tabelas do tipo TABLE são retornadas.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTablePaginateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTablePaginateUseCase = getInstanceByToken(
      WorkspaceTablePaginateUseCase,
    ),
  ) {}

  @GET({
    url: '/paginated',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        // Sem TableAccessMiddleware: a rota nao tem `:slug`, entao nao ha
        // tabela unica para o middleware resolver. O recorte por VIEW_TABLE
        // roda no use-case, tabela a tabela, pelo mesmo
        // `PermissionService.authorize` que o middleware usa.
      ],
      schema: SCHEMAS['GET /tables/paginated'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof WorkspaceTablePaginateValidator>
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
