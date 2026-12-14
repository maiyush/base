import { AdministratorStorageDeleteValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, DELETE, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { DateContract } from '#services/date/date.contract'
import HttpResponseService from '#services/http-response/http-response.service'
import I18nService from '#services/i18n/i18n.service'

import AdministratorStorageDeleteUseCase from './delete.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Remove permanentemente um arquivo do banco de dados e do sistema de arquivos. Esta ação não pode ser desfeita',
  },
})

@Controller({
  route: '/storage',
})
export default class AdministratorStorageDeleteController {
  private readonly http = getInstanceByToken(HttpResponseService)
  private readonly i18n = getInstanceByToken(I18nService)

  constructor(
    private readonly date: DateContract,
    private readonly useCase: AdministratorStorageDeleteUseCase = getInstanceByToken(
      AdministratorStorageDeleteUseCase,
    ),
  ) {}

  @DELETE({
    url: '/:_id',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
      ],
      schema: SCHEMAS['DELETE /storage/{_id}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof AdministratorStorageDeleteValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params

    // The actor comes from the JWT, never from the body: it is what decides whose file
    // may disappear.
    const result = await this.useCase.execute({
      ...params,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send({
      message: this.i18n.translator(request.locale)('storage.file_deleted'),
      deletedAt: this.date.now().toISOString(),
    })
  }
}
