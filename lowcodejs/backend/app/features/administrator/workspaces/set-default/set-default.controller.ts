import {
  ROLE,
  AdministratorWorkspaceSetDefaultValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorWorkspaceSetDefaultUseCase from './set-default.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Definir o ambiente padrão',
    description:
      'Promove o ambiente a padrão da instalação: passa a ser o destino do login e deixa de ser arquivável. O padrão anterior perde a marca.',
  },
})

@Controller()
export default class AdministratorWorkspaceSetDefaultController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceSetDefaultUseCase = getInstanceByToken(
      AdministratorWorkspaceSetDefaultUseCase,
    ),
  ) {}

  // **Instance** authority: the default is the login destination of every account of the
  // installation, including whoever is not a member of the chosen environment. There is no
  // target guard; changing the default is precisely an operation on an environment
  // other than the current one.
  @PATCH({
    url: '/workspaces/:_id/default',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['PATCH /workspaces/{_id}/default'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorWorkspaceSetDefaultValidator>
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
