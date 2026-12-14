import { AdministratorWorkspaceCreateValidator, ROLE } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorWorkspaceCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Cria um ambiente isolado com database, grupos de sistema e prefixo de storage próprios. O criador entra como administrador.',
  },
})

@Controller()
export default class AdministratorWorkspaceCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceCreateUseCase = getInstanceByToken(
      AdministratorWorkspaceCreateUseCase,
    ),
  ) {}

  // Creating an environment is an installation decision, not a workspace's: it stays with
  // MASTER, the instance super admin.
  @POST({
    url: '/workspaces',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['POST /workspaces'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorWorkspaceCreateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
