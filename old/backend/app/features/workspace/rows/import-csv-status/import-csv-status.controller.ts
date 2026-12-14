import {
  TABLE_PERMISSION,
  WorkspaceRowImportCsvStatusValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { TenantScope } from '#core/tenant-scope'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowImportCsvStatusUseCase from './import-csv-status.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Situação de uma importação de CSV',
    description:
      'Devolve `processing` enquanto o job roda e, ao fim, o mesmo evento final do socket `/csv-import` (importadas, ignoradas e o motivo de cada linha ignorada). Fallback por polling para quando o socket não entrega. Só quem disparou o import consulta.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowImportCsvStatusController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowImportCsvStatusUseCase = getInstanceByToken(
      WorkspaceRowImportCsvStatusUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/imports/csv/:jobId',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.IMPORT_ROW_CSV,
          andPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/rows/imports/csv/{jobId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowImportCsvStatusValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      slug: params.slug,
      jobId: params.jobId,
      actor: AuthenticationMiddleware.actor(request),
      workspaceId: TenantScope.currentWorkspaceId(),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
