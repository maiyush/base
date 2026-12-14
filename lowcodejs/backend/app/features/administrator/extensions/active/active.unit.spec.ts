import type { Extension } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { ExtensionMemoryRepository } from '#repositories/extension/extension.memory.repository'
import { ExtensionWorkspaceStateMemoryRepository } from '#repositories/extension-workspace-state/extension-workspace-state.memory.repository'
import { UserRepository } from '#repositories/user/user.repository'
import ExtensionSettingsVisibilityService from '#services/extension-settings-visibility/extension-settings-visibility.service'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { extensionStateFor, seedExtension } from '#tests/extension-fixtures'

import AdministratorExtensionActiveUseCase from './active.use-case'

describe('extensions > active', () => {
  it('answers the available extensions on in this workspace that the actor may see', async () => {
    const extensions = new ExtensionMemoryRepository()
    const states = new ExtensionWorkspaceStateMemoryRepository()
    const open = seedExtension(extensions, {
      name: 'A',
      extensionId: 'open',
      enabled: true,
      manifestSnapshot: { id: 'open' },
    })
    seedExtension(extensions, {
      name: 'B',
      extensionId: 'restricted',
      enabled: true,
      permissions: { view: ['ADMINISTRATOR'] },
    })
    seedExtension(extensions, {
      name: 'C',
      extensionId: 'unavailable',
      enabled: true,
      available: false,
    })
    const off = seedExtension(extensions, {
      name: 'D',
      extensionId: 'off-here',
      enabled: true,
    })
    const state = await states.findFor(off)
    state.switchTo(false, { available: true, plugin: true })
    await states.save(state)

    const useCase = configureServiceTest({
      service: AdministratorExtensionActiveUseCase,
      mocks: [
        provide(ExtensionStateService, extensionStateFor(extensions, states)),
        provide(UserRepository, { findActiveView: async () => null }),
        provide(UserGroupAuthorityService, {
          isMaster: async () => false,
          resolveGroupSlugs: async () => new Set(['REGISTERED']),
        }),
        provide(ExtensionSettingsVisibilityService, {
          project: async (list: Extension[]): Promise<Extension[]> => list,
        }),
      ],
    })

    const result = await useCase.execute({ actor: actorOf('user-1') })

    expect(result.isRight()).toBe(true)
    expect(result.value).toEqual([
      expect.not.objectContaining({ manifestSnapshot: expect.anything() }),
    ])
    expect(result.value).toMatchObject([{ _id: open.id, name: 'A' }])
  })
})
