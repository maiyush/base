import {
  TABLE_PERMISSION,
  WorkspaceTableArchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTableArchiveUseCase from './archive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Move uma tabela para a lixeira (soft delete). A tabela pode ser restaurada depois ou excluída permanentemente.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableArchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTableArchiveUseCase = getInstanceByToken(
      WorkspaceTableArchiveUseCase,
    ),
  ) {}

  // REMOVE_TABLE, like the screen: with UPDATE_TABLE the editor sent to the
  // trash through the API the table the button did not offer them.
  @PATCH({
    url: '/:slug/archive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.REMOVE_TABLE,
        }),
      ],
      schema: SCHEMAS['PATCH /tables/{slug}/archive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceTableArchiveValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
