import {
  TABLE_PERMISSION,
  WorkspaceRowFileVersionRestoreValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowFileVersionRestoreUseCase from './file-version-restore.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Restaurar versão do arquivo',
    description:
      'A versão volta a ser o arquivo do campo FILE e o arquivo atual entra nas versões no lugar dela. Nada é apagado do armazenamento.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowFileVersionRestoreController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowFileVersionRestoreUseCase = getInstanceByToken(
      WorkspaceRowFileVersionRestoreUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/rows/:_id/files/:fieldId/versions/:versionId/restore',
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
          'POST /tables/{slug}/rows/{_id}/files/{fieldId}/versions/{versionId}/restore'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowFileVersionRestoreValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params
    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
      locale: request.locale,
      __ownOnly: request.ownership?.ownOnly === true,
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
