import {
  TABLE_PERMISSION,
  WorkspaceRowCreateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceRowCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Cria um novo registro em uma tabela com schema dinâmico baseado nos campos da tabela. Autenticação é obrigatória apenas quando a colaboração da tabela é "restrita". Tabelas com colaboração "aberta" ou visibilidade "FORM" permitem acesso público.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowCreateUseCase = getInstanceByToken(
      WorkspaceRowCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/rows',
    options: {
      config: PUBLIC_ROUTE,
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: true,
        }),
        // The public form and open collaboration accept writes without a session:
        // without a quota, a script writes nonstop to the tenant database and fires
        // `beforeSave` and automation on each record (`backend.md` §4.10).
        RateLimitMiddleware.hook(LIMITER.rowCreateAnonymous),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_ROW,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/rows'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowCreateValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      ...params,
      data: body,
      actor: request.actor,
      locale: request.locale,
      __isOwner: request.ownership?.isOwner,
      __isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
