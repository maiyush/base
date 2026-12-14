import {
  TABLE_PERMISSION,
  CascadeDropdownChildOptionsValidator,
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

import CascadeDropdownChildOptionsListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Listar opções do campo dependente (filho)',
    description:
      'Lista as opções do campo filho do dropdown em cascata, filtradas pelo valor do pai.',
  },
})

@Controller({ route: '/plugins/cascade-dropdown' })
export default class CascadeDropdownChildOptionsListController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: CascadeDropdownChildOptionsListUseCase = getInstanceByToken(
      CascadeDropdownChildOptionsListUseCase,
    ),
  ) {}

  @GET({
    url: '/source/:slug/target/:targetTableSlug/fields/:fieldId/child-options',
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
          'GET /plugins/cascade-dropdown/source/{slug}/target/{targetTableSlug}/fields/{fieldId}/child-options'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof CascadeDropdownChildOptionsValidator,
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
      page: query.page,
      perPage: query.perPage,
      parentValue: query.parentValue,
      search: query.search,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
