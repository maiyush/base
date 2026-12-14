import { WorkspaceFileDownloadValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFileDownloadUseCase from './download.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Obter URL de download',
    description:
      'Devolve uma URL pré-assinada com expiração para baixar o arquivo direto do armazenamento. A URL final e permanente do objeto nunca é exposta.',
  },
})

@Controller({
  route: '/files',
})
export default class WorkspaceFileDownloadController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFileDownloadUseCase = getInstanceByToken(
      WorkspaceFileDownloadUseCase,
    ),
  ) {}

  @GET({
    url: '/:_id/download',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['GET /files/{_id}/download'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceFileDownloadValidator, 'params' | 'query'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const {
      params: { _id },
      query: { download },
    } = request
    // The actor comes from the JWT, never from the query: it is what decides whose file
    // may become a pre-signed URL.
    const result = await this.useCase.execute({
      _id,
      download: download === true,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
