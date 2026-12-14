import {
  ROLE,
  TABLE_PERMISSION,
  WorkspaceRowBulkDeleteValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowBulkDeleteUseCase from './bulk-delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Exclui permanentemente múltiplos registros de uma tabela. Operação irreversível (hard delete).',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowBulkDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowBulkDeleteUseCase = getInstanceByToken(
      WorkspaceRowBulkDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:slug/rows/bulk-delete',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.REMOVE_ROW,
        }),
        // Permanent deletion belongs to the MASTER (USER-FLOWS, roles):
        // REMOVE_ROW only sends to the trash (develop audit 2026-10-26).
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['DELETE /tables/{slug}/rows/bulk-delete'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowBulkDeleteValidator, 'params' | 'body'>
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
