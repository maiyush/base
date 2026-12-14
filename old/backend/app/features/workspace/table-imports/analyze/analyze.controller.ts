import {
  TABLE_PERMISSION,
  WorkspaceTableImportAnalyzeValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTableImportAnalyzeUseCase from './analyze.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Analisar a planilha e sugerir o tipo de cada coluna',
    description:
      'Reprocessa o arquivo da sessão com a aba e a linha de cabeçalho escolhidas, e devolve, por coluna, o tipo sugerido, os valores distintos com contagem e uma amostra. A sugestão nunca é imposta: o commit lê a configuração que o usuário deixou.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableImportAnalyzeController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTableImportAnalyzeUseCase = getInstanceByToken(
      WorkspaceTableImportAnalyzeUseCase,
    ),
  ) {}

  @POST({
    url: '/imports/:importId/analyze',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_TABLE,
        }),
      ],
      schema: SCHEMAS['POST /tables/imports/{importId}/analyze'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceTableImportAnalyzeValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
