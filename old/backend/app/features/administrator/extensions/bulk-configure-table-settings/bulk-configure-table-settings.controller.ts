import {
  AREA_CAPABILITY,
  AdministratorExtensionBulkConfigureTableSettingsValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorExtensionBulkConfigureTableSettingsUseCase from './bulk-configure-table-settings.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary:
      'Configura as settings de múltiplas tabelas para um plugin row-access-guard',
    description:
      'Persiste tableSettings[tableId] para N tabelas e chama onTableBound em cada uma. Restrito a usuários com MANAGE_PLUGINS.',
  },
})

@Controller({
  route: '/extensions',
})
export default class AdministratorExtensionBulkConfigureTableSettingsController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorExtensionBulkConfigureTableSettingsUseCase = getInstanceByToken(
      AdministratorExtensionBulkConfigureTableSettingsUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:_id/bulk-table-settings',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_PLUGINS),
      ],
      schema: SCHEMAS['PATCH /extensions/{_id}/bulk-table-settings'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorExtensionBulkConfigureTableSettingsValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const {
      params: { _id },
      body,
    } = request
    const result = await this.useCase.execute({
      _id,
      tableSettings: body.tableSettings,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
