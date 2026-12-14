import {
  AREA_CAPABILITY,
  AdministratorUserExportCsvValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import CsvExportService from '#services/csv-export/csv-export.service'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AdministratorUserExportCsvUseCase from './export-csv.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Exporta os usuários que casam com o filtro em CSV. Exige a capacidade MANAGE_USERS.',
  },
})

@Controller({
  route: '/users',
})
export default class AdministratorUserExportCsvController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly csvExport: CsvExportService,
    private readonly useCase: AdministratorUserExportCsvUseCase = getInstanceByToken(
      AdministratorUserExportCsvUseCase,
    ),
  ) {}

  @GET({
    url: '/exports/csv',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.export),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_USERS),
      ],
      schema: SCHEMAS['GET /users/exports/csv'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof AdministratorUserExportCsvValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const query = request.query

    // Dates come out in the exporter's clock; the use-case validates the time zone.
    const result = await this.useCase.execute(
      { ...query, locale: request.locale },
      {
        timeZone: request.headers['x-timezone'],
      },
    )

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const filename = this.csvExport.filename('usuarios')

    return this.http.sendCsv(response, filename, result.value)
  }
}
