import {
  AREA_CAPABILITY,
  AdministratorExtensionToggleValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorExtensionToggleUseCase from './toggle.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Ativa ou desativa uma extensão',
    description:
      'Alterna o flag enabled. Tentar habilitar uma extensão indisponível resulta em 400. Exige a capacidade MANAGE_TOOLS.',
  },
})

@Controller({
  route: '/extensions',
})
export default class AdministratorExtensionToggleController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorExtensionToggleUseCase = getInstanceByToken(
      AdministratorExtensionToggleUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:_id/toggle',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_TOOLS),
      ],
      schema: SCHEMAS['PATCH /extensions/{_id}/toggle'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorExtensionToggleValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const {
      params: { _id },
      body: { enabled },
    } = request
    const result = await this.useCase.execute({
      _id,
      enabled,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
