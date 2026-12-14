import { WorkspaceFileChangesValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedQuery } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFileChangesUseCase from './changes.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Listar mudanças desde um marco',
    description:
      'Arquivos criados, alterados ou apagados depois do timestamp informado, já com URL pré-assinada de download quando aplicável. Alimenta o agente de sincronização: deleção entra pela data, e não só a criação, senão o agente nunca saberia que um arquivo sumiu do remoto.',
  },
})

@Controller({
  route: '/files',
})
export default class WorkspaceFileChangesController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFileChangesUseCase = getInstanceByToken(
      WorkspaceFileChangesUseCase,
    ),
  ) {}

  @GET({
    url: '/changes',
    options: {
      onRequest: [AuthenticationMiddleware.hook({ optional: false })],
      schema: SCHEMAS['GET /files/changes'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedQuery<typeof WorkspaceFileChangesValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const payload = request.query

    // The actor comes from the JWT, never from the query: it is what decides which files the
    // page may contain.
    const result = await this.useCase.execute({
      ...payload,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
