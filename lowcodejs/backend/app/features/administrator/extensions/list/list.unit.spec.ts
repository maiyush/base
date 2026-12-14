import type { Extension } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { ExtensionMemoryRepository } from '#repositories/extension/extension.memory.repository'
import { ExtensionWorkspaceStateMemoryRepository } from '#repositories/extension-workspace-state/extension-workspace-state.memory.repository'
import ExtensionSettingsVisibilityService from '#services/extension-settings-visibility/extension-settings-visibility.service'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { extensionStateFor, seedExtension } from '#tests/extension-fixtures'

import AdministratorExtensionListUseCase from './list.use-case'

describe('extensions > list', () => {
  it('answers the whole catalog with the workspace state, without removed tables', async () => {
    const extensions = new ExtensionMemoryRepository()
    const states = new ExtensionWorkspaceStateMemoryRepository()
    const bound = seedExtension(extensions, { name: 'B' })
    seedExtension(extensions, {
      name: 'A',
      extensionId: 'gone',
      available: false,
      trashed: true,
    })
    const state = await states.findFor(bound)
    state.switchTo(true, { available: true, plugin: true })
    state.scopeTo(
      { mode: 'specific', tableIds: ['live', 'removed'] },
      { supportsScopeAll: false },
    )
    await states.save(state)

    const useCase = configureServiceTest({
      service: AdministratorExtensionListUseCase,
      mocks: [
        provide(
          ExtensionStateService,
          extensionStateFor(extensions, states, ['live']),
        ),
        provide(ExtensionSettingsVisibilityService, {
          project: async (list: Extension[]): Promise<Extension[]> => list,
        }),
      ],
    })

    const result = await useCase.execute({ actor: actorOf('user-1') })

    expect(result.isRight()).toBe(true)
    expect(result.value).toMatchObject([
      { name: 'A', enabled: false },
      {
        _id: bound.id,
        name: 'B',
        enabled: true,
        tableScope: { mode: 'specific', tableIds: ['live'] },
      },
    ])
  })
})
