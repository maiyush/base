import {
  ROLE,
  AdministratorWorkspaceUnarchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorWorkspaceUnarchiveUseCase from './unarchive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Tira o workspace da lixeira e devolve as memberships arquivadas em cascata.',
  },
})

@Controller()
export default class AdministratorWorkspaceUnarchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceUnarchiveUseCase = getInstanceByToken(
      AdministratorWorkspaceUnarchiveUseCase,
    ),
  ) {}

  // The same authority as archiving: instance MASTER. It does not use the target
  // guard because the restored environment is never the current plane; nobody is
  // inside an archived environment.
  @PATCH({
    url: '/workspaces/:_id/unarchive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['PATCH /workspaces/{_id}/unarchive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorWorkspaceUnarchiveValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      _id: params._id,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
