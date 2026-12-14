import {
  AdministratorSettingUpdateValidator,
  AREA_CAPABILITY,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedBody } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { PermissionMiddleware } from '#middleware/permission.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import AdministratorSettingUpdateUseCase from './update.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    description:
      'Atualiza as configurações do sistema incluindo locale, upload de arquivos e configurações de email',
  },
})

@Controller({
  route: '/setting',
})
export default class AdministratorSettingUpdateController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: AdministratorSettingUpdateUseCase = getInstanceByToken(
      AdministratorSettingUpdateUseCase,
    ),
  ) {}

  @PUT({
    url: '',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        PermissionMiddleware.hook(AREA_CAPABILITY.MANAGE_SETTINGS),
      ],
      schema: SCHEMAS['PUT /setting'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedBody<typeof AdministratorSettingUpdateValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const payload = request.body

    const result = await this.useCase.execute({
      ...payload,
      actor: AuthenticationMiddleware.actor(request),
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
