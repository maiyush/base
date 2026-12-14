import { PublicTemplateStylesheetValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import HttpResponseService from '#services/http-response/http-response.service'

import PublicTemplateStylesheetUseCase from './stylesheet.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Folha de estilo do template',
    description:
      'Pública: o login também é tematizado. Devolve o theme.css validado no boot, com as fontes reescritas para esta API. A URL leva ?v=<versão>, então o cache é imutável por um ano.',
  },
})

@Controller({
  route: '/templates',
})
export default class PublicTemplateStylesheetController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PublicTemplateStylesheetUseCase = getInstanceByToken(
      PublicTemplateStylesheetUseCase,
    ),
  ) {}

  @GET({
    url: '/:id/theme.css',
    options: {
      config: PUBLIC_ROUTE,
      schema: SCHEMAS['GET /templates/{id}/theme.css'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof PublicTemplateStylesheetValidator,
        'params' | 'query'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params } = request
    const result = await this.useCase.execute({
      ...params,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response
      .status(200)
      .type('text/css; charset=utf-8')
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .send(result.value)
  }
}
