import type { Extension as ExtensionRecord } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { Extension } from '#domain/extension/extension.entity'
import { ExtensionMemoryRepository } from '#repositories/extension/extension.memory.repository'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { ExtensionWorkspaceStateMemoryRepository } from '#repositories/extension-workspace-state/extension-workspace-state.memory.repository'
import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import ExtensionSettingsVisibilityService from '#services/extension-settings-visibility/extension-settings-visibility.service'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { extensionStateFor, seedExtension } from '#tests/extension-fixtures'

import AdministratorExtensionToggleUseCase from './toggle.use-case'

type World = {
  readonly extensions: ExtensionMemoryRepository
  readonly states: ExtensionWorkspaceStateMemoryRepository
  readonly useCase: AdministratorExtensionToggleUseCase
}

/** The actor administers no settings: the response leaves them out. */
function world(): World {
  const extensions = new ExtensionMemoryRepository()
  const states = new ExtensionWorkspaceStateMemoryRepository()
  const useCase = configureServiceTest({
    service: AdministratorExtensionToggleUseCase,
    mocks: [
      provide(ExtensionRepository, extensions),
      provide(ExtensionWorkspaceStateRepository, states),
      provide(ExtensionStateService, extensionStateFor(extensions, states)),
      provide(ExtensionSettingsVisibilityService, {
        project: async (list: ExtensionRecord[]): Promise<ExtensionRecord[]> =>
          list.map((extension) => ({ ...extension, tableSettings: {} })),
      }),
    ],
  })
  return { extensions, states, useCase }
}

async function enabledIn(
  states: ExtensionWorkspaceStateMemoryRepository,
  extension: Extension,
): Promise<boolean> {
  return (await states.findFor(extension)).snapshot().enabled
}

describe('extensions > toggle', () => {
  it('turns the extension on in the workspace, not in the catalog', async () => {
    const { extensions, states, useCase } = world()
    const extension = seedExtension(extensions)

    const result = await useCase.execute({
      _id: extension.id,
      enabled: true,
      actor: actorOf('user-1'),
    })

    expect(result.value).toMatchObject({ _id: extension.id, enabled: true })
    expect(await enabledIn(states, extension)).toBe(true)
    expect(
      (await extensions.findLiveById(extension.id))?.snapshot().enabled,
    ).toBe(false)
  })

  it('answers 404 for a missing or trashed extension', async () => {
    const { extensions, useCase } = world()
    const trashed = seedExtension(extensions, { trashed: true })

    for (const _id of [trashed.id, 'missing']) {
      expect(
        (
          await useCase.execute({
            _id,
            enabled: true,
            actor: actorOf('user-1'),
          })
        ).value,
      ).toMatchObject({ status: 404, code: 'EXTENSION_NOT_FOUND' })
    }
  })

  it('answers 400 turning on an unavailable extension', async () => {
    const { extensions, states, useCase } = world()
    const extension = seedExtension(extensions, { available: false })

    expect(
      (
        await useCase.execute({
          _id: extension.id,
          enabled: true,
          actor: actorOf('user-1'),
        })
      ).value,
    ).toMatchObject({ status: 400, code: 'EXTENSION_UNAVAILABLE' })
    expect(await enabledIn(states, extension)).toBe(false)
  })

  it('answers 409 turning off a plugin bound to tables', async () => {
    const { extensions, states, useCase } = world()
    const extension = seedExtension(extensions, {
      enabled: true,
      tableScope: { mode: 'specific', tableIds: ['t1'] },
    })

    expect(
      (
        await useCase.execute({
          _id: extension.id,
          enabled: false,
          actor: actorOf('user-1'),
        })
      ).value,
    ).toMatchObject({ status: 409, code: 'EXTENSION_HAS_TABLE_BINDING' })
    expect(await enabledIn(states, extension)).toBe(true)
  })

  it('turns off an unbound plugin, settings cut for the actor', async () => {
    const { extensions, states, useCase } = world()
    const extension = seedExtension(extensions, { pkg: 'core', enabled: true })

    const result = await useCase.execute({
      _id: extension.id,
      enabled: false,
      actor: actorOf('user-1'),
    })

    expect(result.value).toMatchObject({ enabled: false, tableSettings: {} })
    expect(await enabledIn(states, extension)).toBe(false)
  })
})
