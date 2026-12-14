import {
  AREA_CAPABILITY,
  AdministratorWorkspaceMemberUpdateGroupsValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import { WorkspaceTargetMiddleware } from '#middleware/workspace-target.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorWorkspaceMemberUpdateGroupsUseCase from './update-groups.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Atualizar grupos do membro',
  },
})

@Controller()
export default class AdministratorWorkspaceMemberUpdateGroupsController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceMemberUpdateGroupsUseCase = getInstanceByToken(
      AdministratorWorkspaceMemberUpdateGroupsUseCase,
    ),
  ) {}

  @PUT({
    url: '/workspaces/:_id/members/:userId',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_WORKSPACE),
        WorkspaceTargetMiddleware.hook(),
      ],
      schema: SCHEMAS['PUT /workspaces/{_id}/members/{userId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorWorkspaceMemberUpdateGroupsValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...body,
      workspaceId: params._id,
      targetUserId: params.userId,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
