import {
  AdministratorWorkspaceUpdateValidator,
  AREA_CAPABILITY,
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

import AdministratorWorkspaceUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Renomeia o workspace. O identificador não muda: ele nomeia o database e o prefixo dos arquivos já gravados.',
  },
})

@Controller()
export default class AdministratorWorkspaceUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceUpdateUseCase = getInstanceByToken(
      AdministratorWorkspaceUpdateUseCase,
    ),
  ) {}

  @PUT({
    url: '/workspaces/:_id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_WORKSPACE),
        WorkspaceTargetMiddleware.hook(),
      ],
      schema: SCHEMAS['PUT /workspaces/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorWorkspaceUpdateValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...body,
      _id: params._id,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
