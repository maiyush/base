import { ROLE, AdministratorWorkspaceArchiveValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorWorkspaceArchiveUseCase from './archive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Envia o workspace para a lixeira. As collections e os arquivos do ambiente são preservados.',
  },
})

@Controller()
export default class AdministratorWorkspaceArchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceArchiveUseCase = getInstanceByToken(
      AdministratorWorkspaceArchiveUseCase,
    ),
  ) {}

  // Deleting a whole environment brings down a customer's data: it stays with
  // MASTER, like the creation.
  @PATCH({
    url: '/workspaces/:_id/archive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['PATCH /workspaces/{_id}/archive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorWorkspaceArchiveValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      _id: params._id,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
