import { AREA_CAPABILITY } from '@lowcodejs/shared'
import type { User } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { UserFactory } from '#database/factories/user.factory'
import AdministratorSettingShowUseCase from '#features/administrator/settings/show/show.use-case'
import { UserRepository } from '#repositories/user/user.repository'
import LlmConfigService from '#services/llm-config/llm-config.service'
import SettingService from '#services/setting/setting.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'

/**
 * The field tier of `GET /setting` was decided in the controller (MASTER or
 * `MANAGE_SETTINGS` through the group closure) and passed ready to the use-case. Now the
 * use-case decides; the spec pins that the decision is the same.
 */

// A partial double of the document: the cut only reads the listed keys. `provide`
// passes through a `Proxy`, so the contract does not require the whole `Setting`.
const setting = {
  SYSTEM_NAME: 'Instalacao',
  STORAGE_ENDPOINT: 'https://s3.interno',
  FILE_UPLOAD_ACCEPTED: 'jpg;png',
  MODEL_CLONE_TABLES: [],
}

const actor = UserFactory.makeUser({ _id: 'u1' })

function useCase(input: {
  isMaster: boolean
  capabilities: string[]
  found?: User | null
}): { useCase: AdministratorSettingShowUseCase; lookedUp: string[] } {
  const lookedUp: string[] = []
  const instance = configureServiceTest({
    service: AdministratorSettingShowUseCase,
    mocks: [
      provide(SettingService, {
        current: async (): Promise<typeof setting> => setting,
        instance: async (): Promise<typeof setting> => setting,
        dataDriver: async (): Promise<string> => 'mongo',
      }),
      provide(LlmConfigService, {
        resolve: (): object => ({
          provider: 'OPENAI',
          apiKey: null,
          model: 'm',
          baseUrl: null,
        }),
      }),
      provide(UserRepository, {
        findActiveView: async (id: string): Promise<User | null> => {
          lookedUp.push(id)
          if (input.found === undefined) return actor
          return input.found
        },
      }),
      provide(UserGroupAuthorityService, {
        resolveCapabilities: async (): Promise<Set<string>> =>
          new Set(input.capabilities),
        isMaster: async (): Promise<boolean> => input.isMaster,
      }),
    ],
  })
  return { useCase: instance, lookedUp }
}

describe('AdministratorSettingShowUseCase — field range', () => {
  it('a regular account gets neither infrastructure nor SECRETS_CONFIGURED', async () => {
    const { useCase: show, lookedUp } = useCase({
      isMaster: false,
      capabilities: [],
    })

    const result = await show.execute({ actor: actorOf('u1') })

    expect(lookedUp).toEqual(['u1'])
    expect(result.isRight()).toBe(true)
    expect(result.value).toHaveProperty('SYSTEM_NAME', 'Instalacao')
    expect(result.value).not.toHaveProperty('STORAGE_ENDPOINT')
    expect(result.value).not.toHaveProperty('SECRETS_CONFIGURED')
  })

  it('MANAGE_SETTINGS recebe a infraestrutura', async () => {
    const { useCase: show } = useCase({
      isMaster: false,
      capabilities: [AREA_CAPABILITY.MANAGE_SETTINGS],
    })

    const result = await show.execute({ actor: actorOf('u1') })

    expect(result.value).toHaveProperty(
      'STORAGE_ENDPOINT',
      'https://s3.interno',
    )
    expect(result.value).toHaveProperty('SECRETS_CONFIGURED')
  })

  it('MASTER gets the infrastructure without the capability', async () => {
    const { useCase: show } = useCase({ isMaster: true, capabilities: [] })

    const result = await show.execute({ actor: actorOf('u1') })

    expect(result.value).toHaveProperty('STORAGE_ENDPOINT')
  })

  it('an account not found falls into the regular tier', async () => {
    const { useCase: show } = useCase({
      isMaster: false,
      capabilities: [],
      found: null,
    })

    const result = await show.execute({ actor: actorOf('') })

    expect(result.value).not.toHaveProperty('STORAGE_ENDPOINT')
  })
})
