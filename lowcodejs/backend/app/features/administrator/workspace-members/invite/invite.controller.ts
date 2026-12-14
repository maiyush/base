import {
  AREA_CAPABILITY,
  AdministratorWorkspaceMemberInviteValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import { WorkspaceTargetMiddleware } from '#middleware/workspace-target.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorWorkspaceMemberInviteUseCase from './invite.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Convidar membro',
    description:
      'Vincula uma conta existente ao workspace com um ou mais grupos deste ambiente.',
  },
})

@Controller()
export default class AdministratorWorkspaceMemberInviteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceMemberInviteUseCase = getInstanceByToken(
      AdministratorWorkspaceMemberInviteUseCase,
    ),
  ) {}

  @POST({
    url: '/workspaces/:_id/members',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_WORKSPACE),
        WorkspaceTargetMiddleware.hook(),
      ],
      schema: SCHEMAS['POST /workspaces/{_id}/members'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorWorkspaceMemberInviteValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...body,
      workspaceId: params._id,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
