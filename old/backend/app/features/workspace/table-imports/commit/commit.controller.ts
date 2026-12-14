import {
  TABLE_PERMISSION,
  WorkspaceTableImportCommitValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTableImportCommitUseCase from './commit.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Disparar a importação',
    description:
      'Grava o de-para escolhido e enfileira o job que cria a tabela, os campos, as tabelas relacionadas e os registros. Responde 202: o progresso chega pelo Socket.IO no namespace /table-file-import, room job:{plano}:{jobId}, e também por GET /tables/imports/:importId. Idempotente por sessão — um segundo POST devolve o mesmo job.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableImportCommitController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTableImportCommitUseCase = getInstanceByToken(
      WorkspaceTableImportCommitUseCase,
    ),
  ) {}

  @POST({
    url: '/imports/:importId/commit',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_TABLE,
        }),
      ],
      schema: SCHEMAS['POST /tables/imports/{importId}/commit'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceTableImportCommitValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...body,
      importId: params.importId,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(202).send(result.value)
  }
}
