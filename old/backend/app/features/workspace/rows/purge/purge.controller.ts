import {
  ROLE,
  TABLE_PERMISSION,
  WorkspaceRowPurgeValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowPurgeUseCase from './purge.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Exclui permanentemente todos os registros que estão na lixeira de uma tabela. Operação irreversível.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowPurgeController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowPurgeUseCase = getInstanceByToken(
      WorkspaceRowPurgeUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:slug/rows/purge',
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
      schema: SCHEMAS['DELETE /tables/{slug}/rows/purge'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedParams<typeof WorkspaceRowPurgeValidator>>,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      actor: request.actor,
      locale: request.locale,
      __ownOnly: request.ownership?.ownOnly === true,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
