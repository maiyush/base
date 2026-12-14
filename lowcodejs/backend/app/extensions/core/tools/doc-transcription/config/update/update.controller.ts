import { DocTranscriptionUpdateConfigValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PATCH, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { docTranscriptionGuards } from '#extensions/core/tools/doc-transcription/_shared.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import DocTranscriptionConfigUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Atualizar configuração da transcrição de documentos',
    description:
      'Atualiza a configuração singleton via merge parcial (todos os campos opcionais). Restrito a MASTER e ADMINISTRATOR.',
  },
})

@Controller({ route: '/tools' })
export default class DocTranscriptionConfigUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: DocTranscriptionConfigUpdateUseCase = getInstanceByToken(
      DocTranscriptionConfigUpdateUseCase,
    ),
  ) {}

  @PATCH({
    url: '/doc-transcription/config',
    options: {
      onRequest: docTranscriptionGuards,
      schema: SCHEMAS['PATCH /tools/doc-transcription/config'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof DocTranscriptionUpdateConfigValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body
    const result = await this.useCase.execute({
      ...body,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
