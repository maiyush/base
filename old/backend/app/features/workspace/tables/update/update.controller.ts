import {
  WorkspaceTableUpdateValidator,
  TABLE_PERMISSION,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTableUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Atualiza uma tabela existente: nome, estilo, permissões (binding por ação), convidados, dono, ordenação de campos e layout. Renomear o slug propaga para a coleção dinâmica e campos de relacionamento.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTableUpdateUseCase = getInstanceByToken(
      WorkspaceTableUpdateUseCase,
    ),
  ) {}

  @PUT({
    url: '/:slug',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_TABLE,
        }),
      ],
      schema: SCHEMAS['PUT /tables/{slug}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceTableUpdateValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body: payload } = request
    const result = await this.useCase.execute({
      routeSlug: params.slug,
      ...payload,
      actor: AuthenticationMiddleware.actor(request),
      actorIsOwner: request.ownership?.isOwner ?? false,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
