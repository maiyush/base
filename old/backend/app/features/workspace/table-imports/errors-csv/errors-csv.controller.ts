import {
  TABLE_PERMISSION,
  WorkspaceTableImportErrorsCsvValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import CsvExportService from '#services/csv-export/csv-export.service'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTableImportErrorsCsvUseCase from './errors-csv.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Relatório das linhas que não importaram',
    description:
      'CSV com número da linha, campo, valor e motivo de cada linha recusada. Uma linha inválida não aborta a importação — ela entra aqui e o restante segue.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableImportErrorsCsvController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly csvExport: CsvExportService,
    private readonly useCase: WorkspaceTableImportErrorsCsvUseCase = getInstanceByToken(
      WorkspaceTableImportErrorsCsvUseCase,
    ),
  ) {}

  @GET({
    url: '/imports/:importId/errors/csv',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_TABLE,
        }),
      ],
      schema: SCHEMAS['GET /tables/imports/{importId}/errors/csv'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceTableImportErrorsCsvValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      importId: params.importId,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const filename = this.csvExport.filename('erros-importacao')

    return this.http.sendCsv(response, filename, result.value)
  }
}
