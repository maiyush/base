import { GenerateTestDataGenerateValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, POST, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { generateTestDataGuards } from '#extensions/core/tools/generate-test-data/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import GenerateTestDataTestDataGenerateUseCase from './generate.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Gerar dados de teste',
    description:
      'Inicia um job assíncrono para gerar registros de teste em massa para uma tabela selecionada.',
  },
})

@Controller({ route: '/tools' })
export default class GenerateTestDataTestDataGenerateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: GenerateTestDataTestDataGenerateUseCase = getInstanceByToken(
      GenerateTestDataTestDataGenerateUseCase,
    ),
  ) {}

  @POST({
    url: '/generate-test-data',
    options: {
      onRequest: generateTestDataGuards,
      schema: SCHEMAS['POST /tools/generate-test-data'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof GenerateTestDataGenerateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute(
      body,
      AuthenticationMiddleware.actor(request),
    )

    if (result.isLeft()) return this.http.sendError(response, result.value)

    // 202 Accepted: asynchronous job started
    return response.status(202).send(result.value)
  }
}
