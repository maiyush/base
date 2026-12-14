import {
  TABLE_PERMISSION,
  WorkspaceRowBulkMoveListValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowBulkMoveListUseCase from './bulk-move-list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Transferir todos os cards de uma coluna para outra',
    description:
      'Move de uma vez os cards de uma coluna do Kanban para outra, preservando a ordem relativa e colocando-os depois dos que já estavam no destino. `from` e `to` são ids de opção do campo de lista; `null` significa "sem coluna". **As automações do card não rodam** — é uma reorganização do quadro, e o caminho normal dispararia um e-mail por card. Cards que o solicitante não pode escrever voltam em `skipped`, e o que passar do teto de 1000 volta em `remaining`.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowBulkMoveListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowBulkMoveListUseCase = getInstanceByToken(
      WorkspaceRowBulkMoveListUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/rows/bulk-move-list',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema: SCHEMAS['PATCH /tables/{slug}/rows/bulk-move-list'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRowBulkMoveListValidator,
        'params' | 'body'
      >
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
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
