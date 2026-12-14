import {
  TABLE_PERMISSION,
  WorkspaceFileBatchCommitValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { RequestHeaders } from '#core/request-headers'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFileBatchCommitUseCase from './commit.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Criar um registro por arquivo do lote',
    description:
      'Enfileira o job que grava os anexos e cria os registros. Progresso em tempo real pelo namespace Socket.IO /row-file-batch. Com `batchId`, o lote veio do envio de um .zip; sem ele, o lote nasce aqui a partir de arquivos que o navegador já enviou pelo upload em partes. Com `batchId`, e idempotente: um segundo POST devolve o mesmo job. Sem ele, o cabecalho opcional `Idempotency-Key` (8 a 128 letras, digitos, hifens ou sublinhados, gerado pelo cliente uma vez por intencao e reaproveitado no retry) faz o mesmo: o mesmo dono com a mesma chave recebe o mesmo lote e o mesmo job; a chave em andamento responde 409 IDEMPOTENCY_KEY_IN_PROGRESS.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFileBatchCommitController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFileBatchCommitUseCase = getInstanceByToken(
      WorkspaceFileBatchCommitUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/rows/imports/files/commit',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/rows/imports/files/commit'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceFileBatchCommitValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      ...body,
      idempotencyKey: RequestHeaders.text(request, 'idempotency-key'),
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(202).send(result.value)
  }
}
