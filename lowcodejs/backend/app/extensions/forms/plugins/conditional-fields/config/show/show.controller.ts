import { TABLE_PERMISSION } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import HTTPException from '#exceptions/http.exception'
import { conditionalFieldsGuard } from '#extensions/forms/plugins/conditional-fields/_shared.middleware'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'

import ConditionalFieldsConfigShowUseCase from './show.use-case'

type RequestWithTable = FastifyRequest<{
  Params: { slug: string }
}>

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Busca a configuração de campos condicionais da tabela.',
  },
})

@Controller({ route: '/plugins/conditional-fields' })
export default class ConditionalFieldsConfigShowController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly useCase: ConditionalFieldsConfigShowUseCase = getInstanceByToken(
      ConditionalFieldsConfigShowUseCase,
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

  @GET({
    url: '/tables/:slug/config',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_TABLE,
        }),
        conditionalFieldsGuard,
      ],
      schema: SCHEMAS['GET /plugins/conditional-fields/tables/{slug}/config'],
    },
  })
  async handle(
    request: RequestWithTable,
    response: FastifyReply,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)
    if (!request.table) return this.tableNotLoaded(t, response)
    const result = await this.useCase.execute({
      ...request.table,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
