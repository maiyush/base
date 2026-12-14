import {
  TABLE_PERMISSION,
  WorkspaceTableUnarchiveValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PATCH } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceTableUnarchiveUseCase from './unarchive.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Restaura uma tabela da lixeira, tornando-a ativa novamente. Bloqueia a restauração quando já existe uma tabela ativa com o mesmo slug.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceTableUnarchiveController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceTableUnarchiveUseCase = getInstanceByToken(
      WorkspaceTableUnarchiveUseCase,
    ),
  ) {}

  @PATCH({
    url: '/:slug/unarchive',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_TABLE,
        }),
      ],
      schema: SCHEMAS['PATCH /tables/{slug}/unarchive'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceTableUnarchiveValidator>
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
