import {
  TABLE_PERMISSION,
  WorkspaceRowGroupAutoSaveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowGroupAutoSaveUseCase from './auto-save.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Persiste um item (subdocumento) de um campo FIELD_GROUP como rascunho (status=draft) com dados parciais reais. Sem _id cria um novo item; com _id atualiza o existente. Nunca bloqueia por campo obrigatório ausente. O corpo é dinâmico.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowGroupAutoSaveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowGroupAutoSaveUseCase = getInstanceByToken(
      WorkspaceRowGroupAutoSaveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/rows/:rowId/groups/:groupSlug/auto-save',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema:
        SCHEMAS[
          'PATCH /tables/{slug}/rows/{rowId}/groups/{groupSlug}/auto-save'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRowGroupAutoSaveValidator,
        'params' | 'query' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query, body: payload } = request
    const result = await this.useCase.execute({
      ...params,
      ...query,
      data: payload,
      actor: request.actor,
      locale: request.locale,
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
      __ownOnly: request.ownership?.ownOnly,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
