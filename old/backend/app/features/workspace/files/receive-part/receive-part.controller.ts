import { WorkspaceFileReceivePartValidator } from '@lowcodejs/shared'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { Controller, getInstanceByToken, PUT } from 'fastify-decorators'

import { PUBLIC_ROUTE } from '#core/controllers'
import { SCHEMAS } from '#core/openapi/schema.generated'
import { OpenApiDocs } from '#core/openapi/types'
import type { ValidatedParams } from '#core/validator'
import { RateLimitMiddleware } from '#middleware/rate-limit.middleware'
import HttpResponseService from '#services/http-response/http-response.service'
import { LIMITER } from '#start/limiter'

import WorkspaceFileReceivePartUseCase from './receive-part.use-case'

export const docs = OpenApiDocs.defineDocs({
  handle: {
    summary: 'Enviar parte de um upload (armazenamento local)',
    description:
      'Destino de uma URL pré-assinada emitida pelo driver local. O corpo é o binário cru da parte. Não usa JWT: a assinatura HMAC da própria URL é a autorização, como numa URL pré-assinada de S3. Com o driver S3 esta rota não existe do ponto de vista do cliente — as URLs apontam para o bucket.',
  },
})

@Controller({
  route: '/storage',
})
export default class WorkspaceFileReceivePartController {
  private readonly http = getInstanceByToken(HttpResponseService)

  constructor(
    private readonly useCase: WorkspaceFileReceivePartUseCase = getInstanceByToken(
      WorkspaceFileReceivePartUseCase,
    ),
  ) {}

  @PUT({
    url: '/uploads/:uploadId/parts/:partNumber',
    options: {
      config: PUBLIC_ROUTE,
      // A route without a session (the URL signature is the authorization) that accepts a
      // raw binary: the ceiling is against a flood, not against secret guessing.
      //
      // That is why the number is high and the block is short: a 200mb file in
      // 5mb parts is 40 calls, and the browser sends them in parallel.
      // Fail-open on purpose — the house rule only says to deny with Redis down on the
      // authentication routes, and bringing down uploads because of Redis would be worse
      // than the abuse the quota contains.
      onRequest: [RateLimitMiddleware.hook(LIMITER.uploadPart)],
      schema: SCHEMAS['PUT /storage/uploads/{uploadId}/parts/{partNumber}'],
    },
  })
  async handle(
    request: FastifyRequest<
      ValidatedParams<typeof WorkspaceFileReceivePartValidator>
    >,
    response: FastifyReply,
  ): Promise<void> {
    const { uploadId, partNumber } = request.params

    const [path = '', rawQuery] = request.url.split('?')
    const query = Object.fromEntries(new URLSearchParams(rawQuery ?? ''))

    const result = await this.useCase.execute({
      uploadId,
      partNumber,
      // The `application/octet-stream` parser registered in the kernel delivers the
      // raw stream: buffering the whole part would cancel the reason for slicing.
      body: request.raw,
      path,
      query,
      contentLength: request.headers['content-length'],
      locale: request.locale,
    })

    if (result.isLeft()) return this.http.sendError(response, result.value)

    // The client reads the ETag from the header, exactly as it would with S3, and
    // returns it in `complete`.
    response.header('etag', `"${result.value.eTag}"`)
    return response.status(200).send(result.value)
  }
}
