import { WorkspacePageShowValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, GET, getInstanceByToken } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import WorkspacePageShowUseCase from './show.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description: 'Retorna uma página específica pelo slug para renderização',
  },
})

@Controller({
  route: '/pages',
})
export default class WorkspacePageShowController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspacePageShowUseCase = getInstanceByToken(
      WorkspacePageShowUseCase,
    ),
  ) {}

  @GET({
    url: '/:slug',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
      ],
      schema: SCHEMAS['GET /pages/{slug}'],
    },
  })
  async handle(
    request: FastifyRequest<ValidatedParams<typeof WorkspacePageShowValidator>>,
    response: FastifyReply,
  ): Promise<void> {
    const params = request.params
    const result = await this.useCase.execute({
      ...params,
      actor: request.actor,
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
