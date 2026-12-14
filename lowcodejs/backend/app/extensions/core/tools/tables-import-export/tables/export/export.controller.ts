import { TablesImportExportTableExportValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { tablesImportExportGuards } from '#extensions/core/tools/tables-import-export/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import TablesImportExportTableExportUseCase from './export.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Export table',
    description:
      'Exports one or more table structures and/or data as JSON (multi-table format v2)',
  },
})

@Controller({
  route: '/tools',
})
export default class TablesImportExportTableExportController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: TablesImportExportTableExportUseCase = getInstanceByToken(
      TablesImportExportTableExportUseCase,
    ),
  ) {}

  @POST({
    url: '/export-table',
    options: {
      onRequest: [
        ...tablesImportExportGuards,
        RateLimitMiddleware.hook(LIMITER.export),
      ],
      schema: SCHEMAS['POST /tools/export-table'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof TablesImportExportTableExportValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
