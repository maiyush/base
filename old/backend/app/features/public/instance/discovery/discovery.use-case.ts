import type { Either } from '@lowcodejs/shared'
import { right } from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { Origins } from '#core/origin'
import type HTTPException from '#exceptions/http.exception'
import { Env } from '#start/env'

type InstanceInfoDiscoveryResponse = {
  readonly product: 'lowcodejs'
  readonly api: string
  readonly app: string
  readonly mcp: {
    readonly url: string
    readonly transport: 'http'
    readonly auth: string
    readonly workspaceHeader: string
  }
  readonly version: {
    readonly commit: string | null
    readonly buildTime: string | null
  }
}

type Response = Either<HTTPException, InstanceInfoDiscoveryResponse>

@Service()
export default class PublicInstanceDiscoveryUseCase {
  execute(): Promise<Response> {
    return Promise.resolve(
      right({
        product: 'lowcodejs',
        api: Origins.serverUrl(),
        app: Origins.clientUrl(),
        mcp: {
          url: Origins.mcpServerUrl(),
          transport: 'http',
          // The MCP client has no way to guess this, and without the two header
          // names the connection fails with 401 without saying what was missing.
          auth: 'Authorization: Bearer <segredo gerado no quadro>',
          workspaceHeader: 'X-Workspace',
        },
        version: {
          commit: Env.GIT_COMMIT ?? null,
          buildTime: Env.BUILD_TIME ?? null,
        },
      }),
    )
  }
}
