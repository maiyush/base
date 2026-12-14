import {
  TABLE_PERMISSION,
  WorkspaceTableSchemaImportValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceTableSchemaImportUseCase from './schema-import.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Importar tabelas em lote a partir de um schema YAML',
    description:
      'Cria múltiplas tabelas em uma única requisição a partir de um YAML declarativo. Cada tabela e seus campos são criados em sequência; erros são reportados individualmente sem abortar as demais. Relacionamentos cross-table dentro do mesmo schema são resolvidos em um segundo passe.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableSchemaImportController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTableSchemaImportUseCase = getInstanceByToken(
      WorkspaceTableSchemaImportUseCase,
    ),
  ) {}

  @POST({
    url: '/schema-import',
    options: {
      bodyLimit: 5 * 1024 * 1024,
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.import),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_TABLE,
        }),
      ],
      schema: SCHEMAS['POST /tables/schema-import'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof WorkspaceTableSchemaImportValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      yaml: body.yaml,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
