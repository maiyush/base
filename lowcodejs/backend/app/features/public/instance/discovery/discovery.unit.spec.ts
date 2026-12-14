import { describe, expect, it } from 'vitest'

import { Origins } from '#core/origin'
import { fromContainer } from '#tests/di-fixtures'

import PublicInstanceDiscoveryUseCase from './discovery.use-case'

const useCase = fromContainer<PublicInstanceDiscoveryUseCase>(
  PublicInstanceDiscoveryUseCase,
)

describe('PublicInstanceDiscoveryUseCase', () => {
  it('answers where the API, the app and the MCP endpoint live', async () => {
    const result = await useCase().execute()

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject({
      product: 'lowcodejs',
      api: Origins.serverUrl(),
      app: Origins.clientUrl(),
      mcp: {
        url: Origins.mcpServerUrl(),
        transport: 'http',
        workspaceHeader: 'X-Workspace',
      },
    })
  })
})
