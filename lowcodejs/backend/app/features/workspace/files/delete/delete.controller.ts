import { WorkspaceFileDeleteValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFileDeleteUseCase from './delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // Derived summary would read "Remover arquivo"; the route aborts an upload.
    summary: 'Abortar upload em andamento',
    description:
      'Descarta as partes já enviadas ao armazenamento e remove o registro PENDING. Não alcança arquivo já concluído — para esse, use DELETE /storage/:_id.',
  },
})

@Controller({
  route: '/files',
})
export default class WorkspaceFileDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFileDeleteUseCase = getInstanceByToken(
      WorkspaceFileDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:_id',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['DELETE /files/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFileDeleteValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { _id } = request.params

    const result = await this.useCase.execute({
      _id,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(204).send()
  }
}
