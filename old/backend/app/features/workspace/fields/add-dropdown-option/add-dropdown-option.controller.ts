import {
  TABLE_PERMISSION,
  WorkspaceFieldAddDropdownOptionValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceFieldAddDropdownOptionUseCase from './add-dropdown-option.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Adicionar opção a um dropdown',
    description:
      'Acrescenta uma opção a um campo DROPDOWN com opções customizadas ligadas. Exige poder criar ou editar registro da tabela, e não UPDATE_FIELD: é o recurso de quem preenche o formulário.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceFieldAddDropdownOptionController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFieldAddDropdownOptionUseCase = getInstanceByToken(
      WorkspaceFieldAddDropdownOptionUseCase,
    ),
  ) {}

  // VIEW_TABLE at the door; the right to write a row (create OR edit) is
  // checked in the use-case, since the middleware cannot express it as an "or".
  @POST({
    url: '/:slug/fields/:_id/dropdown-option',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_TABLE,
        }),
      ],
      schema: SCHEMAS['POST /tables/{slug}/fields/{_id}/dropdown-option'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof WorkspaceFieldAddDropdownOptionValidator,
        'params' | 'body'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, body: payload } = request
    const result = await this.useCase.execute({
      ...payload,
      ...params,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(201).send(result.value)
  }
}
