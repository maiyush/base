import {
  TABLE_PERMISSION,
  ROW_FILE_BATCH_MAX_BYTES,
  WorkspaceFileBatchUploadValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'
import MultipartService from '#services/multipart/multipart.service'
import { LIMITER } from '#start/limiter'

import WorkspaceFileBatchUploadUseCase from './upload.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // The `format: 'binary'` marker is what makes the generator emit
    // `consumes: ['multipart/form-data']`. Without it the route is documented
    // as JSON and every generated client sends the wrong body -- which is what
    // happened to `POST /tables/{slug}/rows/imports/csv`.
    body: {
      type: 'object',
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Arquivo .zip com os anexos (máximo 100 MB)',
        },
      },
    },
    summary: 'Enviar um .zip para criar um registro por arquivo',
    description:
      'Guarda o .zip numa sessão de lote e devolve a lista de arquivos que ele contém, já sem diretórios, __MACOSX e dotfiles. Não descompacta e não cria registro nenhum: isso é do commit, depois de o usuário revisar os títulos.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFileBatchUploadController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly multipart: MultipartService,
    private readonly useCase: WorkspaceFileBatchUploadUseCase = getInstanceByToken(
      WorkspaceFileBatchUploadUseCase,
    ),
  ) {}

  // The `rows/imports/` prefix, where `import-csv` already lives: `rows/file-batch/`
  // would open a second URL space for the same idea.
  @POST({
    url: '/:slug/rows/imports/files/archive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.import),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/rows/imports/files/archive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFileBatchUploadValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)
    const params = request.params

    // The cap goes to the parser: without it the archive was read whole (up
    // to the kernel's 200 MB) before the use-case refused it.
    const file = await this.multipart.readFile(
      request,
      ROW_FILE_BATCH_MAX_BYTES,
    )

    if (file.kind === 'missing') {
      return this.http.sendError(
        response,
        HTTPException.BadRequest(
          t('row.archive_file_required'),
          'ARCHIVE_FILE_REQUIRED',
        ),
      )
    }

    if (file.kind === 'too-large') {
      return this.http.sendError(
        response,
        HTTPException.PayloadTooLarge(
          t('row.archive_too_large'),
          'ARCHIVE_TOO_LARGE',
        ),
      )
    }

    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
      filename: file.filename,
      buffer: file.buffer,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
