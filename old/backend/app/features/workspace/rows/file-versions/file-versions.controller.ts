import {
  TABLE_PERMISSION,
  WorkspaceRowFileVersionsValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowFileVersionsUseCase from './file-versions.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Versões do arquivo',
    description:
      'O arquivo atual de um campo FILE do registro e as versões que ele substituiu, da mais nova à mais antiga, com quem enviou cada troca.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowFileVersionsController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowFileVersionsUseCase = getInstanceByToken(
      WorkspaceRowFileVersionsUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/:_id/files/:fieldId/versions',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/rows/{_id}/files/{fieldId}/versions'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowFileVersionsValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params
    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
      locale: request.locale,
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
