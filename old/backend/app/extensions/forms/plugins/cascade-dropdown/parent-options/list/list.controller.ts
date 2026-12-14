import {
  TABLE_PERMISSION,
  CascadeDropdownParentOptionsValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { cascadeDropdownGuard } from '#extensions/forms/plugins/cascade-dropdown/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import CascadeDropdownParentOptionsListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Listar opções do campo controlador (pai)',
    description: 'Lista as opções do campo pai do dropdown em cascata.',
  },
})

@Controller({ route: '/plugins/cascade-dropdown' })
export default class CascadeDropdownParentOptionsListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: CascadeDropdownParentOptionsListUseCase = getInstanceByToken(
      CascadeDropdownParentOptionsListUseCase,
    ),
  ) {}

  @GET({
    url: '/source/:slug/target/:targetTableSlug/fields/:fieldId/parent-options',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
        cascadeDropdownGuard,
      ],
      schema:
        SCHEMAS[
          'GET /plugins/cascade-dropdown/source/{slug}/target/{targetTableSlug}/fields/{fieldId}/parent-options'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof CascadeDropdownParentOptionsValidator,
        'params' | 'query'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query } = request
    const result = await this.useCase.execute({
      sourceTableSlug: params.slug,
      targetTableSlug: params.targetTableSlug,
      targetFieldId: params.fieldId,
      search: query.search,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
