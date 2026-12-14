import {
  TABLE_PERMISSION,
  WorkspaceAiAccessCreateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import HTTPException from '#exceptions/http.exception'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'

import WorkspaceAiAccessCreateUseCase from './create.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    // Derived summary would read "Criar tabela": the route sits under the table's tag.
    summary: 'Gerar credencial de agente para o quadro',
    description:
      'Cria uma credencial que permite a um agente de IA ler e escrever neste quadro **agindo como quem a gerou**. O segredo volta uma unica vez, nesta resposta. A credencial nunca concede remocao. Exige UPDATE_ROW: quem nao pode escrever no quadro pela tela tambem nao pode delegar a escrita.',
  },
})

@Controller({ route: 'tables' })
export default class WorkspaceAiAccessCreateController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly useCase: WorkspaceAiAccessCreateUseCase = getInstanceByToken(
      WorkspaceAiAccessCreateUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/ai-access',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/ai-access'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<typeof WorkspaceAiAccessCreateValidator, 'params' | 'body'>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const t = this.i18n.translator(request.locale)
    const { body } = request
    // Both guards have already run; absence here would be a chain defect, and
    // not client input. The check is worth it because the type is optional.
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
      table: request.table,
      workspace: request.workspace ?? null,
      actor: request.actor,
      label: body.label,
      expiresInDays: body.expiresInDays,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
