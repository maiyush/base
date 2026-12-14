import {
  TABLE_PERMISSION,
  WorkspaceRowGroupExportCsvValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { RequestHeaders } from '#core/request-headers'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import CsvExportService from '#services/csv-export/csv-export.service'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceRowGroupExportCsvUseCase from './export-csv.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Gera um arquivo CSV com os itens de um campo FIELD_GROUP de uma row. Exige EXPORT_ROW_CSV e VIEW_ROW na tabela. Cap de 500.000 linhas.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowGroupExportCsvController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly csvExport: CsvExportService,
    private readonly useCase: WorkspaceRowGroupExportCsvUseCase = getInstanceByToken(
      WorkspaceRowGroupExportCsvUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/:rowId/groups/:groupSlug/exports/csv',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.export),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.EXPORT_ROW_CSV,
          andPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema:
        SCHEMAS[
          'GET /tables/{slug}/rows/{rowId}/groups/{groupSlug}/exports/csv'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowGroupExportCsvValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const timeZone = RequestHeaders.text(request, 'x-timezone')

    const result = await this.useCase.execute({
      ...params,
      timeZone,
      actor: request.actor,
      locale: request.locale,
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const filename = this.csvExport.filename(
      `tabela-${params.slug}-grupo-${params.groupSlug}`,
    )

    return this.http.sendCsv(response, filename, result.value)
  }
}
