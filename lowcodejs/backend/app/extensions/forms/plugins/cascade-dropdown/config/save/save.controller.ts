import {
  TABLE_PERMISSION,
  CascadeDropdownSaveConfigValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PUT, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { cascadeDropdownGuard } from '#extensions/forms/plugins/cascade-dropdown/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import CascadeDropdownConfigSaveUseCase from './save.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Salvar configuração do dropdown em cascata',
    description:
      'Salva a configuração do dropdown em cascata de um campo de relacionamento.',
  },
})

@Controller({ route: '/plugins/cascade-dropdown' })
export default class CascadeDropdownConfigSaveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: CascadeDropdownConfigSaveUseCase = getInstanceByToken(
      CascadeDropdownConfigSaveUseCase,
    ),
  ) {}

  @PUT({
    url: '/tables/:slug/fields/:fieldId/config',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_FIELD,
        }),
        cascadeDropdownGuard,
      ],
      schema:
        SCHEMAS[
          'PUT /plugins/cascade-dropdown/tables/{slug}/fields/{fieldId}/config'
        ],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof CascadeDropdownSaveConfigValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body } = request
    const result = await this.useCase.execute({
      targetTableSlug: params.slug,
      targetFieldId: params.fieldId,
      body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
