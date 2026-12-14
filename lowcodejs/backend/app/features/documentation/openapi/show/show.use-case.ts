import type { Either } from '@lowcodejs/shared'
import { right } from '@lowcodejs/shared'
import type { FastifyInstance } from 'fastify'
import {
  FastifyInstanceToken,
  getInstanceByToken,
  Service,
} from 'fastify-decorators'

import type HTTPException from '#exceptions/http.exception'

type DocumentationOpenapiShowResponse = ReturnType<FastifyInstance['swagger']>

type Response = Either<HTTPException, DocumentationOpenapiShowResponse>

@Service()
export default class DocumentationOpenapiShowUseCase {
  /**
   * The document `@fastify/swagger` built in memory from the same route
   * schemas, read at call time: the container receives the Fastify instance
   * when the controllers bootstrap, after this class may already exist.
   */
  execute(): Promise<Response> {
    const server = getInstanceByToken<FastifyInstance>(FastifyInstanceToken)
    return Promise.resolve(right(server.swagger()))
  }
}
