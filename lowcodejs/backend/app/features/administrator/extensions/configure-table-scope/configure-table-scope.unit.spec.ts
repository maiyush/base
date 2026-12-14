import { EXTENSION_TYPE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { Extension } from '#domain/extension/extension.entity'
import { ExtensionMemoryRepository } from '#repositories/extension/extension.memory.repository'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { ExtensionWorkspaceStateMemoryRepository } from '#repositories/extension-workspace-state/extension-workspace-state.memory.repository'
import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import { TableRepository } from '#repositories/table/table.repository'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import { provide } from '#tests/di-fixtures'
import { extensionStateFor, seedExtension } from '#tests/extension-fixtures'

import AdministratorExtensionConfigureTableScopeUseCase from './configure-table-scope.use-case'

type World = {
  readonly extensions: ExtensionMemoryRepository
  readonly states: ExtensionWorkspaceStateMemoryRepository
  readonly useCase: AdministratorExtensionConfigureTableScopeUseCase
}

/**
 * `tables` are the tables of this workspace; `guard` is what the plugin
 * registered at boot (`null`: no guard registered).
 */
function world(
  options: {
    readonly tables?: ReadonlyArray<string>
    readonly guard?: { readonly supportsScopeAll: boolean } | null
  } = {},
): World {
  const tables = options.tables ?? ['t1', 't2']
  const extensions = new ExtensionMemoryRepository()
  const states = new ExtensionWorkspaceStateMemoryRepository()
  const useCase = configureServiceTest({
    service: AdministratorExtensionConfigureTableScopeUseCase,
    mocks: [
      provide(ExtensionRepository, extensions),
      provide(ExtensionWorkspaceStateRepository, states),
      provide(
        ExtensionStateService,
        extensionStateFor(extensions, states, tables),
      ),
      provide(RowAccessGuardService, {
        getGuard: () => options.guard ?? null,
      }),
      provide(TableRepository, {
        existingIds: async (ids: string[]): Promise<Set<string>> =>
          new Set(ids.filter((id) => tables.includes(id))),
      }),
    ],
  })
  return { extensions, states, useCase }
}

async function scopeIn(
  states: ExtensionWorkspaceStateMemoryRepository,
  extension: Extension,
): Promise<unknown> {
  const { tableScope, tableSettings } = (
    await states.findFor(extension)
  ).snapshot()
  return { tableScope, tableSettings }
}

describe('extensions > configure-table-scope', () => {
  it('binds the chosen tables and answers the merged extension', async () => {
    const { extensions, states, useCase } = world()
    const extension = seedExtension(extensions)

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: extension.id,
      tableScope: { mode: 'specific', tableIds: ['t1'] },
    })

    expect(result.value).toMatchObject({
      _id: extension.id,
      tableScope: { mode: 'specific', tableIds: ['t1'] },
    })
    expect(await scopeIn(states, extension)).toEqual({
      tableScope: { mode: 'specific', tableIds: ['t1'] },
      tableSettings: {},
    })
  })

  it('no table chosen unbinds, settings included', async () => {
    const { extensions, states, useCase } = world()
    const extension = seedExtension(extensions, {
      tableScope: { mode: 'specific', tableIds: ['t1'] },
      tableSettings: { t1: {} },
    })

    await useCase.execute({
      locale: 'pt-BR',
      _id: extension.id,
      tableScope: { mode: 'specific', tableIds: [] },
    })

    expect(await scopeIn(states, extension)).toEqual({
      tableScope: { mode: 'none', tableIds: [] },
      tableSettings: {},
    })
  })

  it('answers 404 for a missing extension', async () => {
    const { useCase } = world()

    expect(
      (
        await useCase.execute({
          locale: 'pt-BR',
          _id: 'missing',
          tableScope: { mode: 'none', tableIds: [] },
        })
      ).value,
    ).toMatchObject({ status: 404, code: 'EXTENSION_NOT_FOUND' })
  })

  it('answers 400 for an extension that is not a plugin', async () => {
    const { extensions, useCase } = world()
    const extension = seedExtension(extensions, {
      type: EXTENSION_TYPE.MODULE,
    })

    expect(
      (
        await useCase.execute({
          locale: 'pt-BR',
          _id: extension.id,
          tableScope: { mode: 'all', tableIds: [] },
        })
      ).value,
    ).toMatchObject({ status: 400, code: 'TABLE_SCOPE_NOT_APPLICABLE' })
  })

  it('answers 400 for all when the guard cannot enforce it', async () => {
    const { extensions, states, useCase } = world({
      guard: { supportsScopeAll: false },
    })
    const extension = seedExtension(extensions)

    expect(
      (
        await useCase.execute({
          locale: 'pt-BR',
          _id: extension.id,
          tableScope: { mode: 'all', tableIds: [] },
        })
      ).value,
    ).toMatchObject({ status: 400, code: 'TABLE_SCOPE_ALL_NOT_SUPPORTED' })
    expect(await scopeIn(states, extension)).toMatchObject({
      tableScope: { mode: 'none' },
    })
  })

  it('accepts all without a registered guard', async () => {
    const { extensions, states, useCase } = world({ guard: null })
    const extension = seedExtension(extensions)

    await useCase.execute({
      locale: 'pt-BR',
      _id: extension.id,
      tableScope: { mode: 'all', tableIds: [] },
    })

    expect(await scopeIn(states, extension)).toMatchObject({
      tableScope: { mode: 'all' },
    })
  })

  it('answers 404 when a table is not of this workspace, unchanged', async () => {
    const { extensions, states, useCase } = world({ tables: ['t1'] })
    const extension = seedExtension(extensions)

    expect(
      (
        await useCase.execute({
          locale: 'pt-BR',
          _id: extension.id,
          tableScope: { mode: 'specific', tableIds: ['t1', 'other'] },
        })
      ).value,
    ).toMatchObject({ status: 404, code: 'TABLE_NOT_FOUND' })
    expect(await scopeIn(states, extension)).toMatchObject({
      tableScope: { mode: 'none' },
    })
  })
})
