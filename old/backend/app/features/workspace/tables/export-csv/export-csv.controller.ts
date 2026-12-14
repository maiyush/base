import { ROLE, WorkspaceTableExportCsvValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import CsvExportService from '#services/csv-export/csv-export.service'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceTableExportCsvUseCase from './export-csv.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Gera um arquivo CSV com a metadata de todas as tabelas que casam com os filtros aplicados. Restrito a quem tem acesso privilegiado às tabelas. Cap de 500.000 linhas por export.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableExportCsvController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly csvExport: CsvExportService,
    private readonly useCase: WorkspaceTableExportCsvUseCase = getInstanceByToken(
      WorkspaceTableExportCsvUseCase,
    ),
  ) {}

  @GET({
    url: '/exports/csv',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.export),
        // The full listing is for the privileged (MASTER/ADMINISTRATOR through the
        // group closure). Before the denial came from the table guard, which without
        // `:slug` answered 400 `TABLE_REQUIRED` to every non-privileged one: the
        // authorization was a side effect of a validation error (F2-11).
        RoleMiddleware.hook([ROLE.ADMINISTRATOR]),
      ],
      schema: SCHEMAS['GET /tables/exports/csv'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof WorkspaceTableExportCsvValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const query = request.query

    const result = await this.useCase.execute({
      ...query,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const filename = this.csvExport.filename('tabelas')

    return this.http.sendCsv(response, filename, result.value)
  }
}
