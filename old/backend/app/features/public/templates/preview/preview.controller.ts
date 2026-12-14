import { createReadStream } from 'node:fs'

import { PublicTemplatePreviewValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import HttpResponseService from '#services/http-response/http-response.service'

import PublicTemplatePreviewUseCase from './preview.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Miniatura do template',
    description:
      'Pública. Devolve a miniatura declarada em preview no manifesto do template.',
  },
})

@Controller({
  route: '/templates',
})
export default class PublicTemplatePreviewController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PublicTemplatePreviewUseCase = getInstanceByToken(
      PublicTemplatePreviewUseCase,
    ),
  ) {}

  @GET({
    url: '/:id/preview',
    options: {
      config: PUBLIC_ROUTE,
      schema: SCHEMAS['GET /templates/{id}/preview'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof PublicTemplatePreviewValidator, 'params'>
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
      .type(result.value.mime)
      .header('Cache-Control', 'public, max-age=3600')
      .send(createReadStream(result.value.path))
  }
}
