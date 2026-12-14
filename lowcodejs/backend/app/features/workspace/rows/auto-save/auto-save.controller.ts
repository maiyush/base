import {
  TABLE_PERMISSION,
  WorkspaceRowAutoSaveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowAutoSaveUseCase from './auto-save.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Persiste um registro parcial como rascunho (status="draft") sem disparar validações de obrigatoriedade. Quando "_id" é informado na query, atualiza o rascunho existente (registro já publicado responde 409 ROW_NOT_DRAFT: só muda pelo PUT); caso contrário, cria um novo. Apenas o formato/tipo dos campos preenchidos é validado.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowAutoSaveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowAutoSaveUseCase = getInstanceByToken(
      WorkspaceRowAutoSaveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/rows/auto-save',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['PATCH /tables/{slug}/rows/auto-save'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRowAutoSaveValidator,
        'params' | 'query' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query, body: payload } = request
    const result = await this.useCase.execute({
      ...params,
      data: payload,
      ...query,
      actor: request.actor,
      locale: request.locale,
      __ownOnly: request.ownership?.ownOnly,
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
