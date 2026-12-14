import { WorkspaceFilePartsValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFilePartsUseCase from './parts.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Consultar partes já enviadas',
    description:
      'Lista as partes que o armazenamento já recebeu e devolve URLs pré-assinadas novas apenas para as que faltam. É o que permite retomar um upload interrompido a partir da primeira parte ausente, em vez de recomeçar do zero.',
  },
})

@Controller({
  route: '/files',
})
export default class WorkspaceFilePartsController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFilePartsUseCase = getInstanceByToken(
      WorkspaceFilePartsUseCase,
    ),
  ) {}

  @GET({
    url: '/:_id/parts',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['GET /files/{_id}/parts'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFilePartsValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { _id } = request.params

    const result = await this.useCase.execute({
      _id,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
