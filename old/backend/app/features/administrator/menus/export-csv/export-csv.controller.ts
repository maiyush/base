import {
  AREA_CAPABILITY,
  AdministratorMenuExportCsvValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import CsvExportService from '#services/csv-export/csv-export.service'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AdministratorMenuExportCsvUseCase from './export-csv.use-case'

@Controller({
  route: '/menu',
})
export default class AdministratorMenuExportCsvController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly csvExport: CsvExportService,
    private readonly useCase: AdministratorMenuExportCsvUseCase = getInstanceByToken(
      AdministratorMenuExportCsvUseCase,
    ),
  ) {}

  @GET({
    url: '/exports/csv',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.export),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_MENU),
      ],
      schema: SCHEMAS['GET /menu/exports/csv'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof AdministratorMenuExportCsvValidator>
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

    const filename = this.csvExport.filename('menus')

    return this.http.sendCsv(response, filename, result.value)
  }
}
