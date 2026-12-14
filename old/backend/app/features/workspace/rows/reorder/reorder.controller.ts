import {
  TABLE_PERMISSION,
  WorkspaceRowReorderValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowReorderUseCase from './reorder.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Grava apenas o campo de ordem de vários registros em uma única operação. Caminho dedicado ao drag-and-drop (kanban): não valida payload de negócio, não roda script beforeSave, não notifica e não popula a resposta. O campo alvo precisa ser `locked` — os campos de ordem são criados e mantidos pela própria visualização.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowReorderController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowReorderUseCase = getInstanceByToken(
      WorkspaceRowReorderUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/rows/reorder',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema: SCHEMAS['PATCH /tables/{slug}/rows/reorder'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowReorderValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      ...body,
      actor: request.actor,
      locale: request.locale,
      __ownOnly: request.ownership?.ownOnly === true,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
