import {
  TABLE_PERMISSION,
  WorkspaceRowExportCsvValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { RequestHeaders } from '#core/request-headers'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import CsvExportService from '#services/csv-export/csv-export.service'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceRowExportCsvUseCase from './export-csv.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Gera um arquivo CSV (download attachment) com os registros que casam com os filtros aplicados. Exige EXPORT_ROW_CSV e VIEW_ROW na tabela. Cap de 500.000 linhas por export. Colunas dinâmicas baseadas nos campos não-nativos da tabela.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowExportCsvController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly csvExport: CsvExportService,
    private readonly useCase: WorkspaceRowExportCsvUseCase = getInstanceByToken(
      WorkspaceRowExportCsvUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/exports/csv',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.export),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.EXPORT_ROW_CSV,
          andPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/rows/exports/csv'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowExportCsvValidator, 'params' | 'query'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query } = request
    const timeZone = RequestHeaders.text(request, 'x-timezone')

    const result = await this.useCase.execute({
      query: { ...query, ...params, timeZone },
      actor: AuthenticationMiddleware.actor(request),
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const filename = this.csvExport.filename(`tabela-${params.slug}`)

    return this.http.sendCsv(response, filename, result.value)
  }
}
