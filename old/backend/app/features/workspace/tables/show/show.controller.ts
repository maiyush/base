import {
  TABLE_PERMISSION,
  WorkspaceTableShowValidator,
} from '@lowcodejs/shared'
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

import WorkspaceTableShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Retorna uma tabela pelo slug com campos e administradores populados. Autenticação opcional: tabelas públicas podem ser acessadas por visitantes.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTableShowUseCase = getInstanceByToken(
      WorkspaceTableShowUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug',
    options: {
      config: PUBLIC_ROUTE,
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: true,
        }),
        // A read without a session (public table): quota per IP (F2-09).
        RateLimitMiddleware.hook(LIMITER.readAnonymous),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_TABLE,
          // Search form: whoever only creates records reads the table to
          // build the form.
          orPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceTableShowValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      actor: request.actor,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
