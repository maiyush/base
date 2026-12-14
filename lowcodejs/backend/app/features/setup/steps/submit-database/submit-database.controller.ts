import { SetupStepSubmitDatabaseValidator, ROLE } from '@lowcodejs/shared'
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

import SetupStepSubmitDatabaseUseCase from './submit-database.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Escolher o banco das tabelas de dados no setup wizard',
    description:
      'Define se as tabelas criadas no low-code vivem no MongoDB ou no PostgreSQL. Etapa 3 do setup wizard. A escolha é única: não pode ser alterada depois. Postgres só é aceito quando o servidor tem DATA_POSTGRES_URL configurada.',
  },
})

@Controller({
  route: '/setup',
})
export default class SetupStepSubmitDatabaseController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: SetupStepSubmitDatabaseUseCase = getInstanceByToken(
      SetupStepSubmitDatabaseUseCase,
    ),
  ) {}

  @PUT({
    url: '/step/database',
    options: {
      onRequest: [
        RateLimitMiddleware.hook(LIMITER.setupStep),
        SetupBootstrapMiddleware.hook(),
        AuthenticationMiddleware.hook({ optional: false }),
        RoleMiddleware.hook([ROLE.MASTER]),
      ],
      schema: SCHEMAS['PUT /setup/step/database'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof SetupStepSubmitDatabaseValidator>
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
