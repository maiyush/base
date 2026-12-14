import { WorkspaceRowPreviewValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceRowPreviewUseCase from './preview.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Título do registro para o preview do link compartilhado',
    description:
      'Devolve só o título do registro (campo de título da tabela) e o nome da tabela, sem a guarda de visibilidade: é o que o crawler anônimo do preview (WhatsApp, Slack) lê. Aponte o registro por `_id` ou por `rowSlug`.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowPreviewController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowPreviewUseCase = getInstanceByToken(
      WorkspaceRowPreviewUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/rows/preview',
    options: {
      config: PUBLIC_ROUTE,
      onRequest: [
        // Without `TableAccessMiddleware` on purpose: the link preview is read
        // by an anonymous crawler, and the decision to expose the title to whoever has the
        // link is in the use-case.
        AuthenticationMiddleware.hook({
          optional: true,
        }),
        // A read without a session (public table): quota per IP (F2-09).
        RateLimitMiddleware.hook(LIMITER.readAnonymous),
      ],
      schema: SCHEMAS['GET /tables/{slug}/rows/preview'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceRowPreviewValidator, 'params' | 'query'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query } = request
    const result = await this.useCase.execute({
      ...params,
      ...query,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
