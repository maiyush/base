import {
  EXTENSION_TYPE,
  TABLE_PERMISSION,
  RegisterIpRegisterValidator,
} from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, POST } from 'fastify-decorators'

import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { AuthenticationMiddleware } from '#middleware/authentication.middleware'
import { ExtensionActiveMiddleware } from '#middleware/extension-active.middleware'
import { TableAccessMiddleware } from '#middleware/table-access.middleware'
import HttpResponseService from '#services/http-response/http-response.service'

import RegisterIpRowIpRegisterUseCase from './register.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Grava o IP do solicitante no registro',
    description:
      'Grava `request.ip` no campo `ip` da row. O IP sai da resolução do Fastify, governada por `TRUSTED_PROXIES`: `X-Forwarded-For` só é lido quando há proxy declarado como confiável.',
  },
})

@Controller({
  route: '/plugins/register-ip',
})
export default class RegisterIpRowIpRegisterController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: RegisterIpRowIpRegisterUseCase = getInstanceByToken(
      RegisterIpRowIpRegisterUseCase,
    ),
  ) {}

  @POST({
    url: '/:slug/:rowId',
    options: {
      onRequest: [
        AuthenticationMiddleware.hook({
          optional: false,
        }),
        TableAccessMiddleware.hook({
          requiredPermission: TABLE_PERMISSION.UPDATE_ROW,
        }),
        ExtensionActiveMiddleware.hook({
          pkg: 'apps',
          type: EXTENSION_TYPE.PLUGIN,
          extensionId: 'register-ip',
        }),
      ],
      schema: SCHEMAS['POST /plugins/register-ip/{slug}/{rowId}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof RegisterIpRegisterValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { slug, rowId } = request.params

    const result = await this.useCase.execute({
      slug,
      rowId,
      ip: request.ip,
      actor: AuthenticationMiddleware.actor(request),
      __ownOnly: request.ownership?.ownOnly === true,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    return response.status(200).send(result.value)
  }
}
