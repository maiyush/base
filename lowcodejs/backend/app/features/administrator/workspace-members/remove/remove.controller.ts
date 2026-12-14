import {
  AREA_CAPABILITY,
  AdministratorWorkspaceMemberRemoveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import { WorkspaceTargetMiddleware } from '#middleware/workspace-target.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorWorkspaceMemberRemoveUseCase from './remove.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Remover membro',
  },
})

@Controller()
export default class AdministratorWorkspaceMemberRemoveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceMemberRemoveUseCase = getInstanceByToken(
      AdministratorWorkspaceMemberRemoveUseCase,
    ),
  ) {}

  @DELETE({
    url: '/workspaces/:_id/members/:userId',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_WORKSPACE),
        WorkspaceTargetMiddleware.hook(),
      ],
      schema: SCHEMAS['DELETE /workspaces/{_id}/members/{userId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorWorkspaceMemberRemoveValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      workspaceId: params._id,
      userId: params.userId,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
