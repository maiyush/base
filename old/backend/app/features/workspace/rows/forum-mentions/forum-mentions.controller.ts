import {
  TABLE_PERMISSION,
  WorkspaceRowForumMentionsValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspaceRowForumMentionsUseCase from './forum-mentions.use-case'

export const docs = OpenApiDocs.defineDocs({
  unread: {
    summary: 'Conta as menções não lidas do usuário no fórum, por canal',
    description:
      'Devolve, para cada canal (registro) de uma tabela com estilo FORUM que o usuário enxerga, quantas mensagens o mencionam e ainda não foram marcadas como lidas. Só números do próprio usuário: o conteúdo das mensagens não sai, mesmo quando o grupo de mensagens é oculto na listagem.',
  },
})

@Controller({
  route: 'tables',
})
export default class WorkspaceRowForumMentionsController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceRowForumMentionsUseCase = getInstanceByToken(
      WorkspaceRowForumMentionsUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug/forum/mentions/unread',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.VIEW_ROW,
        }),
      ],
      schema: SCHEMAS['GET /tables/{slug}/forum/mentions/unread'],
    },
  })
  async unread(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceRowForumMentionsValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
