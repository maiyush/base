import {
  TABLE_PERMISSION,
  WorkspaceRowMentionCandidatesValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceRowMentionCandidatesUseCase from './mention-candidates.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Quem pode ser mencionado no registro',
    description:
      'Os membros ativos do ambiente que leem a tabela e este registro (VIEW_ROW e guarda de linha), só com `_id` e `name`, buscando pelo nome. É a mesma regra da notificação de menção; o seletor `@` do Kanban usa esta rota no lugar de `/users/lookup`.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowMentionCandidatesController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowMentionCandidatesUseCase = getInstanceByToken(
      WorkspaceRowMentionCandidatesUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/:_id/mention-candidates',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        // Each keystroke after "@" becomes a search, like the user lookup.
        RateLimitMiddleware.hook(LIMITER.userLookup),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/rows/{_id}/mention-candidates'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceRowMentionCandidatesValidator,
        'params' | 'query'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query } = request
    const result = await this.useCase.execute({
      ...params,
      ...query,
      actor: AuthenticationMiddleware.actor(request),
      locale: request.locale,
      isOwner: request.ownership?.isOwner,
      isAdministrator: request.ownership?.isAdministrator,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
