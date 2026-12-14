import { createReadStream } from 'node:fs'

import { PublicTemplateFontValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import HttpResponseService from '#services/http-response/http-response.service'

import PublicTemplateFontUseCase from './font.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Fonte do template',
    description:
      'Pública. Só serve arquivo declarado em fonts no manifesto do template; qualquer outro nome é 404.',
  },
})

@Controller({
  route: '/templates',
})
export default class PublicTemplateFontController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: PublicTemplateFontUseCase = getInstanceByToken(
      PublicTemplateFontUseCase,
    ),
  ) {}

  @GET({
    url: '/:id/fonts/:file',
    options: {
      config: PUBLIC_ROUTE,
      schema: SCHEMAS['GET /templates/{id}/fonts/{file}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof PublicTemplateFontValidator, 'params'>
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
      .header('Cache-Control', 'public, max-age=31536000, immutable')
      .send(createReadStream(result.value.path))
  }
}
