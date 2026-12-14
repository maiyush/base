import {
  AREA_CAPABILITY,
  AdministratorExtensionConfigureTableScopeValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorExtensionConfigureTableScopeUseCase from './configure-table-scope.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Configura o escopo por tabela de uma extensão (plugin)',
    description:
      'Define se o plugin aparece em todas as tabelas (mode=all) ou apenas em um conjunto (mode=specific + tableIds). Exige a capacidade MANAGE_PLUGINS.',
  },
})

@Controller({
  route: '/extensions',
})
export default class AdministratorExtensionConfigureTableScopeController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorExtensionConfigureTableScopeUseCase = getInstanceByToken(
      AdministratorExtensionConfigureTableScopeUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:_id/table-scope',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_PLUGINS),
      ],
      schema: SCHEMAS['PATCH /extensions/{_id}/table-scope'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorExtensionConfigureTableScopeValidator,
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
      tableScope: { mode: body.mode, tableIds: body.tableIds },
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
