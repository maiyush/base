import { TABLE_PERMISSION, FILE_IMPORT_MAX_SIZE } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import HTTPException from '#exceptions/http.exception'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'
import MultipartService from '#services/multipart/multipart.service'
import { LIMITER } from '#start/limiter'

import WorkspaceTableImportUploadUseCase from './upload.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // The `format: 'binary'` marker is what makes the generator emit
    // `consumes: ['multipart/form-data']`. Without it the route is documented
    // as JSON and every generated client sends the wrong body.
    body: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Planilha a importar (CSV ou XLSX, máximo 25 MB)',
        },
      },
    },
    summary: 'Enviar planilha para criar uma tabela',
    description:
      'Recebe um CSV ou XLSX, guarda o arquivo numa sessão de importação e devolve as primeiras linhas cruas, as abas e o separador detectado. Não cria tabela nenhuma: a criação acontece no commit, depois de o usuário revisar o de-para.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableImportUploadController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly multipart: MultipartService,
    private readonly useCase: WorkspaceTableImportUploadUseCase = getInstanceByToken(
      WorkspaceTableImportUploadUseCase,
    ),
  ) {}

  @POST({
    url: '/imports/file',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.import),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_TABLE,
        }),
      ],
      schema: SCHEMAS['POST /tables/imports/file'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const t = this.i18n.translator(request.locale)
    // The cap goes to the parser: without it the sheet was read whole (up to
    // the kernel's 200 MB) before the use-case refused it.
    const file = await this.multipart.readFile(request, FILE_IMPORT_MAX_SIZE)

    if (file.kind === 'missing') {
      return this.http.sendError(
        response,
        HTTPException.BadRequest(
          t('table.file_import_file_missing'),
          'FILE_IMPORT_FILE_MISSING',
          { file: t('table.field_error_file_missing') },
        ),
      )
    }

    if (file.kind === 'too-large') {
      return this.http.sendError(
        response,
        HTTPException.BadRequest(t('table.file_too_large'), 'FILE_TOO_LARGE', {
          file: t('table.field_error_file_too_large'),
        }),
      )
    }

    const result = await this.useCase.execute({
      buffer: file.buffer,
      originalName: file.filename,
      mimetype: file.mimetype,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
