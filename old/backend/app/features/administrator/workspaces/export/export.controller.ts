import {
  AREA_CAPABILITY,
  AdministratorWorkspaceExportValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParts } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import { WorkspaceTargetMiddleware } from '#middleware/workspace-target.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import AdministratorWorkspaceExportUseCase from './export.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Exportar ambiente',
    description:
      'Empacota o ambiente em JSON: tabelas, campos, relacionamentos e menus, e com `?rows=true` também os registros. Arquivos não vão junto; o binário fica no storage do ambiente de origem.',
  },
})

@Controller()
export default class AdministratorWorkspaceExportController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorWorkspaceExportUseCase = getInstanceByToken(
      AdministratorWorkspaceExportUseCase,
    ),
  ) {}

  // Exporting takes the whole content of the environment away: it stays with whoever already
  // administers that environment, and the target guard ensures it is that one.
  @GET({
    url: '/workspaces/:_id/export',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({ optional: false }),
        RateLimitMiddleware.hook(LIMITER.export),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_WORKSPACE),
        WorkspaceTargetMiddleware.hook(),
      ],
      schema: SCHEMAS['GET /workspaces/{_id}/export'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParts<
        typeof AdministratorWorkspaceExportValidator,
        'params' | 'query'
      >
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { params, query } = request
    const result = await this.useCase.execute({
      _id: params._id,
      rows: query.rows,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    // `Content-Disposition` so the browser saves it as a file instead of
    // rendering the JSON; it is the same path as the table export.
    response.header(
      'Content-Disposition',
      `attachment; filename="workspace-${result.value.workspace.slug}.json"`,
    )

    return response.status(200).send(result.value)
  }
}
