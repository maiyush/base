import { ROLE, AdministratorErrorLogResolveValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorErrorLogResolveUseCase from './resolve.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Marcar registro de erro como resolvido',
  },
})

@Controller({
  route: '/error-logs',
})
export default class AdministratorErrorLogResolveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorErrorLogResolveUseCase = getInstanceByToken(
      AdministratorErrorLogResolveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:id/resolve',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER, ROLE.ADMINISTRATOR]),
      ],
      schema: SCHEMAS['PATCH /error-logs/{id}/resolve'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorErrorLogResolveValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const {
      params: { id },
      body: { resolved },
    } = request
    const result = await this.useCase.execute({
      id,
      resolved,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
