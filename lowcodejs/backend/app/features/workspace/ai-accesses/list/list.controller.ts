import {
  TABLE_PERMISSION,
  WorkspaceAiAccessListValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'

import WorkspaceAiAccessListUseCase from './list.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // Derived summary would read "Listar tabelas": the route sits under the table's tag.
    summary: 'Listar as proprias credenciais de agente do quadro',
    description:
      'Lista as credenciais que **quem chama** gerou para este quadro, com prefixo, validade, ultimo uso e revogacao. O segredo nao aparece aqui — ele existiu uma vez, na criacao. Credencial de outra pessoa nao e listada.',
  },
})

@Controller({ route: 'tables' })
export default class WorkspaceAiAccessListController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly useCase: WorkspaceAiAccessListUseCase = getInstanceByToken(
      WorkspaceAiAccessListUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/ai-access',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/ai-access'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceAiAccessListValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)

    if (!request.table || !request.actor) {
      return this.http.sendError(
        response,
        HTTPException.Unauthorized(
          t('common.authentication_required'),
          'AUTHENTICATION_REQUIRED',
        ),
      )
    }

    const result = await this.useCase.execute({
      table: request.table._id,
      actor: request.actor,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
