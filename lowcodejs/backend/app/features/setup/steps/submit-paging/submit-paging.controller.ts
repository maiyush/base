import { SetupStepSubmitPagingValidator, ROLE } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { RoleMiddleware } from '#middleware/role.middleware'
import { SetupBootstrapMiddleware } from '#middleware/setup-bootstrap.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import SetupStepSubmitPagingUseCase from './submit-paging.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Configurar paginação e templates de clone no setup wizard',
    description:
      'Define itens por página e tabelas disponíveis para clone. Etapa 7 do setup wizard.',
  },
})

@Controller({
  route: '/setup',
})
export default class SetupStepSubmitPagingController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: SetupStepSubmitPagingUseCase = getInstanceByToken(
      SetupStepSubmitPagingUseCase,
    ),
  ) {}

  @PUT({
    url: '/step/paging',
    options: {
      onRequest: [
        RateLimitMiddleware.hook(LIMITER.setupStep),
        SetupBootstrapMiddleware.hook(),
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['PUT /setup/step/paging'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof SetupStepSubmitPagingValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const payload = request.body
    const result = await this.useCase.execute({
      ...payload,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
