import { AdministratorWorkspaceListValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorWorkspaceListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Workspaces em que o usuário é membro. MASTER, como super admin da instalação, recebe todos, e com `?trashed=true` recebe a lixeira, o único caminho para restaurar.',
  },
})

@Controller()
export default class AdministratorWorkspaceListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceListUseCase = getInstanceByToken(
      AdministratorWorkspaceListUseCase,
    ),
  ) {}

  // Without PermissionMiddleware on purpose: it feeds the switcher, so any
  // authenticated user needs to know which environments they get into.
  @GET({
    url: '/workspaces',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['GET /workspaces'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof AdministratorWorkspaceListValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const query = request.query

    const result = await this.useCase.execute({
      actor: AuthenticationMiddleware.actor(request),
      trashed: query.trashed,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
