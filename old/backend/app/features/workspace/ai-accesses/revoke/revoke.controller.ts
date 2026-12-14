import {
  TABLE_PERMISSION,
  WorkspaceAiAccessRevokeValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'

import WorkspaceAiAccessRevokeUseCase from './revoke.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Revogar uma credencial de agente',
    description:
      'Derruba a credencial na hora: a proxima chamada do agente ja e recusada. So alcanca credencial gerada por quem chama, neste quadro.',
  },
})

@Controller({ route: 'tables' })
export default class WorkspaceAiAccessRevokeController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly useCase: WorkspaceAiAccessRevokeUseCase = getInstanceByToken(
      WorkspaceAiAccessRevokeUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:slug/ai-access/:_id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema: SCHEMAS['DELETE /tables/{slug}/ai-access/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceAiAccessRevokeValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)
    const params = request.params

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
      _id: params._id,
      table: request.table._id,
      actor: request.actor,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
