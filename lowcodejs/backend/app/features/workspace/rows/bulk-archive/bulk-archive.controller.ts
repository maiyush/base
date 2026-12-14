import {
  TABLE_PERMISSION,
  WorkspaceRowBulkArchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowBulkArchiveUseCase from './bulk-archive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Move múltiplos registros para a lixeira, definindo trashed=true e trashedAt. Os registros podem ser restaurados ou excluídos permanentemente depois.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowBulkArchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowBulkArchiveUseCase = getInstanceByToken(
      WorkspaceRowBulkArchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/rows/bulk-archive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema: SCHEMAS['PATCH /tables/{slug}/rows/bulk-archive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowBulkArchiveValidator, 'params' | 'body'>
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
