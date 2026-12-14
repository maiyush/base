import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import { docTranscriptionGuards } from '#extensions/core/tools/doc-transcription/_shared.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import DocTranscriptionConfigShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Obter configuração da transcrição de documentos',
    description:
      'Retorna a configuração singleton (URL/credencial/modelo da API externa e tipos de documento). Restrito a MASTER e ADMINISTRATOR.',
  },
})

@Controller({ route: '/tools' })
export default class DocTranscriptionConfigShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: DocTranscriptionConfigShowUseCase = getInstanceByToken(
      DocTranscriptionConfigShowUseCase,
    ),
  ) {}

  @GET({
    url: '/doc-transcription/config',
    options: {
      onRequest: docTranscriptionGuards,
      schema: SCHEMAS['GET /tools/doc-transcription/config'],
    },
  })
  async handle(request: FastifyRequest, response: FastifyReply): Promise<void> {
    const result = await this.useCase.execute({ locale: request.locale })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
