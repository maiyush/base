import { WorkspaceFileCompleteValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFileCompleteUseCase from './complete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Concluir upload de arquivo',
    description:
      'Fecha o upload no armazenamento com a lista de partes e seus ETags, promove o registro para UPLOADED e devolve os metadados finais. O tamanho gravado é o que o armazenamento reportou, não o declarado no início.',
  },
})

@Controller({
  route: '/files',
})
export default class WorkspaceFileCompleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFileCompleteUseCase = getInstanceByToken(
      WorkspaceFileCompleteUseCase,
    ),
  ) {}

  @POST({
    url: '/:_id/complete',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['POST /files/{_id}/complete'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceFileCompleteValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const {
      params: { _id },
      body: payload,
    } = request
    const result = await this.useCase.execute({
      ...payload,
      _id,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
