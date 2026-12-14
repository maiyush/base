import {
  AREA_CAPABILITY,
  AdministratorWorkspaceGroupListValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import { WorkspaceTargetMiddleware } from '#middleware/workspace-target.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorWorkspaceGroupListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // Derived summary would read "Listar ambientes": the route lists groups.
    summary: 'Listar grupos do workspace',
  },
})

@Controller()
export default class AdministratorWorkspaceGroupListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceGroupListUseCase = getInstanceByToken(
      AdministratorWorkspaceGroupListUseCase,
    ),
  ) {}

  @GET({
    url: '/workspaces/:_id/groups',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_WORKSPACE),
        WorkspaceTargetMiddleware.hook(),
      ],
      schema: SCHEMAS['GET /workspaces/{_id}/groups'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorWorkspaceGroupListValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      workspaceId: params._id,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
