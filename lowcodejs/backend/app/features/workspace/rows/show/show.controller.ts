import { TABLE_PERMISSION, WorkspaceRowShowValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceRowShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Retorna um registro específico pelo seu ID em uma tabela com todos os relacionamentos populados. Autenticação é opcional para tabelas públicas/abertas.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowShowUseCase = getInstanceByToken(
      WorkspaceRowShowUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/:_id',
    options: {
      config: PUBLIC_ROUTE,
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: true,
        }),
        // A read without a session (public table): quota per IP (F2-09).
        RateLimitMiddleware.hook(LIMITER.readAnonymous),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/rows/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedParams<typeof WorkspaceRowShowValidator>>,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params
    const result = await this.useCase.execute({
      ...params,
      actor: request.actor,
      locale: request.locale,
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
