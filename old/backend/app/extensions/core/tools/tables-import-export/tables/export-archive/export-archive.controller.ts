import { TablesImportExportTableExportArchiveValidator } from '@lowcodejs/shared'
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

import TablesImportExportTableExportArchiveUseCase from './export-archive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Export table with attached files',
    description:
      'Exports one or more tables with their data and the files attached to the rows as a ZIP: the same JSON package as `export-table` (`pacote.json`), a `arquivos.json` that links each file to its row and field, and the files under `arquivos/`. Capped at 2000 files and 512 MB. The headers `X-Export-Files-Included` and `X-Export-Files-Skipped` count what went in and what had no binary.',
  },
})

@Controller({
  route: '/tools',
})
export default class TablesImportExportTableExportArchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: TablesImportExportTableExportArchiveUseCase = getInstanceByToken(
      TablesImportExportTableExportArchiveUseCase,
    ),
  ) {}

  @POST({
    url: '/export-table/archive',
    options: {
      onRequest: [
        ...tablesImportExportGuards,
        RateLimitMiddleware.hook(LIMITER.export),
      ],
      schema: SCHEMAS['POST /tools/export-table/archive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof TablesImportExportTableExportArchiveValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const { stream, filename, filesIncluded, filesSkipped } = result.value

    return this.http.sendZip(response, filename, stream, {
      'X-Export-Files-Included': String(filesIncluded),
      'X-Export-Files-Skipped': String(filesSkipped),
    })
  }
}
