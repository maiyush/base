import {
  TABLE_PERMISSION,
  ConditionalFieldsUpdateConfigValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, PUT, getInstanceByToken } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { conditionalFieldsGuard } from '#extensions/forms/plugins/conditional-fields/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'

import ConditionalFieldsConfigUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Atualiza a configuração de campos condicionais da tabela.',
  },
})

@Controller({ route: '/plugins/conditional-fields' })
export default class ConditionalFieldsConfigUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly useCase: ConditionalFieldsConfigUpdateUseCase = getInstanceByToken(
      ConditionalFieldsConfigUpdateUseCase,
    ),
  ) {}

  // `TableAccessMiddleware` always loads the table before the handler; arriving
  // here without it is a route mounted without the middleware.
  private tableNotLoaded(t: Translate, response: FastifyReply): FastifyReply {
    return this.http.sendError(
      response,
      HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND'),
    )
  }

  @PUT({
    url: '/tables/:slug/config',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_TABLE,
        }),
        conditionalFieldsGuard,
      ],
      schema: SCHEMAS['PUT /plugins/conditional-fields/tables/{slug}/config'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof ConditionalFieldsUpdateConfigValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)
    const body = request.body
    if (!request.table) return this.tableNotLoaded(t, response)
    const result = await this.useCase.execute({
      table: request.table,
      rules: body.rules,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
