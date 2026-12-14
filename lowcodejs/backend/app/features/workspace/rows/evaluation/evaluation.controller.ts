import {
  TABLE_PERMISSION,
  WorkspaceRowEvaluationValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowEvaluationUseCase from './evaluation.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Adiciona avaliação a um registro',
    description:
      'Adiciona ou atualiza uma avaliação numérica do usuário em um campo de avaliação de um registro. Cada usuário tem uma única avaliação por campo (upsert). Retorna o registro atualizado.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowEvaluationController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowEvaluationUseCase = getInstanceByToken(
      WorkspaceRowEvaluationUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/rows/:_id/evaluation',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/rows/{_id}/evaluation'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowEvaluationValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body: payload } = request
    const result = await this.useCase.execute({
      ...payload,
      ...params,
      actor: AuthenticationMiddleware.actor(request),
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
