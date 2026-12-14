import {
  TABLE_PERMISSION,
  WorkspaceRowImportCsvValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { RequestHeaders } from '#core/request-headers'
import { TenantScope } from '#core/tenant-scope'
import type { ValidatedParts } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'
import MultipartService from '#services/multipart/multipart.service'
import { LIMITER } from '#start/limiter'

import WorkspaceRowImportCsvUseCase from './import-csv.use-case'

/** CSV file cap on upload. */
const IMPORT_CSV_MAX_BYTES = 20 * 1024 * 1024

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Enfileira um job de importação CSV em background. Progresso via Socket.IO namespace /csv-import, room job:{jobId}, ou por polling em GET /tables/{slug}/rows/imports/csv/{jobId}. O header X-Timezone (IANA) define o fuso das datas sem hora. Exige IMPORT_ROW_CSV e CREATE_ROW na tabela.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowImportCsvController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly multipart: MultipartService,
    private readonly useCase: WorkspaceRowImportCsvUseCase = getInstanceByToken(
      WorkspaceRowImportCsvUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/rows/imports/csv',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.import),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.IMPORT_ROW_CSV,
          andPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/rows/imports/csv'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowImportCsvValidator, 'params' | 'query'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)
    const { params, query } = request
    // The ceiling goes to the multipart, as in the chat upload: without it the CSV was
    // read whole (up to the kernel's 200 MB) and went on as text **inside the
    // job in Redis**. 20 MB covers the 10 thousand rows the worker accepts with
    // room for a wide row.
    const file = await this.multipart.readFile(request, IMPORT_CSV_MAX_BYTES)

    if (file.kind === 'missing') {
      return this.http.sendError(
        response,
        HTTPException.BadRequest(
          t('row.csv_file_required'),
          'INVALID_CSV_FILE',
        ),
      )
    }

    if (file.kind === 'too-large') {
      return this.http.sendError(
        response,
        HTTPException.PayloadTooLarge(
          t('row.csv_file_too_large'),
          'CSV_FILE_TOO_LARGE',
        ),
      )
    }

    // A date without time in the CSV is the importer's midnight, as on the screen: the
    // use-case resolves `?timeZone=` and, without a valid one, the X-Timezone header.
    const headerTimeZone = RequestHeaders.text(request, 'x-timezone')

    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
      csvContent: file.buffer.toString('utf-8'),
      // `currentWorkspaceScope()` is the serializable read of the current plane and
      // returns `null` in the installation, which is the common case, not the exception.
      workspace: TenantScope.currentWorkspaceScope(),
      ...query,
      headerTimeZone,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(202).send(result.value)
  }
}
