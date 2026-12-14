import { TablesImportExportTableImportValidator } from '@lowcodejs/shared'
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

import TablesImportExportTableImportUseCase from './import.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Import table',
    description: 'Imports a table from a previously exported JSON',
  },
})

@Controller({
  route: '/tools',
})
export default class TablesImportExportTableImportController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: TablesImportExportTableImportUseCase = getInstanceByToken(
      TablesImportExportTableImportUseCase,
    ),
  ) {}

  @POST({
    url: '/import-table',
    options: {
      bodyLimit: 50 * 1024 * 1024, // 50MB
      onRequest: [
        ...tablesImportExportGuards,
        RateLimitMiddleware.hook(LIMITER.import),
      ],
      schema: SCHEMAS['POST /tools/import-table'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof TablesImportExportTableImportValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
