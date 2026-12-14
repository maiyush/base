import {
  TABLE_PERMISSION,
  WorkspaceFieldGroupCreateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldGroupCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Cria um novo campo dentro de um FIELD_GROUP. O título de exibição é armazenado em name, enquanto slug é a chave técnica segura.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldGroupCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldGroupCreateUseCase = getInstanceByToken(
      WorkspaceFieldGroupCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/groups/:groupSlug/fields',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_FIELD,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/groups/{groupSlug}/fields'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceFieldGroupCreateValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body: payload } = request
    const result = await this.useCase.execute({
      ...payload,
      tableSlug: params.slug,
      groupSlug: params.groupSlug,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
