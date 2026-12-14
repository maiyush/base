import {
  TABLE_PERMISSION,
  WorkspaceRowImportCsvTemplateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowImportCsvTemplateUseCase from './import-csv-template.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Baixa template CSV para importação de registros',
    description:
      'Retorna arquivo CSV com o cabeçalho (nomes dos campos importáveis) e uma linha de exemplo no formato que cada coluna espera. Use para preparar o arquivo de importação. Exige IMPORT_ROW_CSV e CREATE_ROW na tabela.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowImportCsvTemplateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowImportCsvTemplateUseCase = getInstanceByToken(
      WorkspaceRowImportCsvTemplateUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/imports/csv/template',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.IMPORT_ROW_CSV,
          andPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/rows/imports/csv/template'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowImportCsvTemplateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return this.http.sendCsv(
      response,
      result.value.filename,
      result.value.stream,
    )
  }
}
