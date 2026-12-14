import {
  AREA_CAPABILITY,
  EXTENSION_TYPE,
  TABLE_PERMISSION,
  CloneTableCreateValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import CloneTableTableCloneUseCase from './clone.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Clone table',
    description:
      'Clones one or more tables using table IDs and an optional name/prefix',
  },
})

@Controller({
  route: '/tools',
})
export default class CloneTableTableCloneController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: CloneTableTableCloneUseCase = getInstanceByToken(
      CloneTableTableCloneUseCase,
    ),
  ) {}

  @POST({
    url: '/clone-table',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        // Cloning reads the structure — and, with `copyDataTableIds`, the **rows** —
        // of any table by id, without going through the row guard nor
        // `TableAccessMiddleware`. The capability belongs to the tool:
        // `MANAGE_TOOLS` covered the five tools at once, and granting "use
        // tools" also granted exporting someone else's table and importing a script
        // executed on the server.
        PermissionMiddleware.hook(AREA_CAPABILITY.USE_CLONE_TABLE),
        // Cloning creates a table: the tool's capability does not replace the one for
        // creating a table, which `POST /tables` requires.
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.CREATE_TABLE,
        }),
        ExtensionActiveMiddleware.hook({
          pkg: 'core',
          type: EXTENSION_TYPE.TOOL,
          extensionId: 'clone-table',
        }),
      ],
      schema: SCHEMAS['POST /tools/clone-table'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedBody<typeof CloneTableCreateValidator>>,
    response: FastifyReply,
  ): Promise<void> {
    const body = request.body

    const result = await this.useCase.execute({
      ...body,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    const { table, fieldIdMap } = result.value
    const tables = result.value.tables ?? [table]
    const fieldIdMaps = result.value.fieldIdMaps ?? {
      [table._id]: fieldIdMap,
    }

    return response.status(201).send({
      tableId: table._id,
      slug: table.slug,
      tables: tables.map((clonedTable) => ({
        tableId: clonedTable._id,
        slug: clonedTable.slug,
        name: clonedTable.name,
      })),
      fieldIdMap,
      fieldIdMaps,
    })
  }
}
