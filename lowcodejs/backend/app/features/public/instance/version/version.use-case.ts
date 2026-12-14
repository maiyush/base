import type { Either } from '@lowcodejs/shared'
import { right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type HTTPException from '#exceptions/http.exception'
import { Env } from '#start/env'

type InstanceInfoVersionResponse = {
  readonly commit: string | null
  readonly buildTime: string | null
  readonly environment: string
}

type Response = Either<HTTPException, InstanceInfoVersionResponse>

@Service()
export default class PublicInstanceVersionUseCase {
  execute(): Promise<Response> {
    return Promise.resolve(
      right({
        commit: Env.GIT_COMMIT ?? null,
        buildTime: Env.BUILD_TIME ?? null,
        environment: Env.NODE_ENV,
      }),
    )
  }
}
