import { GenerateTestDataStatusValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { generateTestDataGuards } from '#extensions/core/tools/generate-test-data/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import GenerateTestDataTestDataStatusUseCase from './status.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Status da geração de dados de teste',
    description:
      'Retorna o progresso (percentual) e o status atual de um job de geração de registros.',
  },
})

@Controller({ route: '/tools' })
export default class GenerateTestDataTestDataStatusController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: GenerateTestDataTestDataStatusUseCase = getInstanceByToken(
      GenerateTestDataTestDataStatusUseCase,
    ),
  ) {}

  @GET({
    url: '/generate-test-data/status/:jobId',
    options: {
      onRequest: generateTestDataGuards,
      schema: SCHEMAS['GET /tools/generate-test-data/status/{jobId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof GenerateTestDataStatusValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { jobId } = request.params
    const result = await this.useCase.execute({
      jobId,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
