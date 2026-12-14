import {
  TABLE_PERMISSION,
  WorkspaceFieldSuggestSlugValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldSuggestSlugUseCase from './suggest-slug.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Sugerir slug do campo',
    description:
      'Sugere um slug de campo seguro, curto e único para uma tabela com base no título de exibição.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldSuggestSlugController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldSuggestSlugUseCase = getInstanceByToken(
      WorkspaceFieldSuggestSlugUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/fields/suggest-slug',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_FIELD,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/fields/suggest-slug'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceFieldSuggestSlugValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body: payload } = request
    const result = await this.useCase.execute({
      name: payload.name,
      tableSlug: params.slug,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
