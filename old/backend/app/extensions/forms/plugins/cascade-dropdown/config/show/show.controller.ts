import {
  TABLE_PERMISSION,
  CascadeDropdownShowConfigValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { cascadeDropdownGuard } from '#extensions/forms/plugins/cascade-dropdown/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import CascadeDropdownConfigShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Obter configuração do dropdown em cascata',
    description:
      'Busca a configuração do dropdown em cascata de um campo de relacionamento.',
  },
})

@Controller({ route: '/plugins/cascade-dropdown' })
export default class CascadeDropdownConfigShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: CascadeDropdownConfigShowUseCase = getInstanceByToken(
      CascadeDropdownConfigShowUseCase,
    ),
  ) {}

  @GET({
    url: '/tables/:slug/fields/:fieldId/config',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_FIELD,
        }),
        cascadeDropdownGuard,
      ],
      schema:
        SCHEMAS[
          'GET /plugins/cascade-dropdown/tables/{slug}/fields/{fieldId}/config'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof CascadeDropdownShowConfigValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params
    const result = await this.useCase.execute({
      targetTableSlug: params.slug,
      targetFieldId: params.fieldId,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
