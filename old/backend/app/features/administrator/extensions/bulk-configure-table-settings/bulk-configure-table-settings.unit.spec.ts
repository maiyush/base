import { left, right, EXTENSION_TYPE } from '@lowcodejs/shared'
import type { Either, RowGuardSettings } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import type { Extension } from '#domain/extension/extension.entity'
import HTTPException from '#exceptions/http.exception'
import { ExtensionMemoryRepository } from '#repositories/extension/extension.memory.repository'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { ExtensionWorkspaceStateMemoryRepository } from '#repositories/extension-workspace-state/extension-workspace-state.memory.repository'
import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import { TableRepository } from '#repositories/table/table.repository'
import RowAccessGuardService from '#services/row-access-guard/row-access-guard.service'
import { provide } from '#tests/di-fixtures'
import { ROW_GUARD_MANIFEST, seedExtension } from '#tests/extension-fixtures'

import AdministratorExtensionBulkConfigureTableSettingsUseCase from './bulk-configure-table-settings.use-case'

type World = {
  readonly extensions: ExtensionMemoryRepository
  readonly states: ExtensionWorkspaceStateMemoryRepository
  readonly useCase: AdministratorExtensionBulkConfigureTableSettingsUseCase
}

/**
 * The guard the plugin registered: settings with `bad` fail its check, and
 * binding the table `refuses` fails. `tables` are the live tables.
 */
const guard = {
  pluginKey: 'apps:hello',
  supportsScopeAll: false,
  checkSettings: (
    settings: RowGuardSettings,
  ): Either<string[], RowGuardSettings> => {
    if (settings.bad) return left(['settings invalidas'])
    return right({ ...settings, normalized: true })
  },
  onTableBound: async (
    _t: unknown,
    table: {
      _id: string
    },
  ): Promise<Either<HTTPException, { ok: true }>> => {
    if (table._id === 'refuses')
      return left(HTTPException.BadRequest('Acesso negado', 'X'))
    return right({ ok: true })
  },
}

function world(options: { readonly registered?: boolean } = {}): World {
  const tables = ['t1', 't2', 'refuses']
  const extensions = new ExtensionMemoryRepository()
  const states = new ExtensionWorkspaceStateMemoryRepository()
  const useCase = configureServiceTest({
    service: AdministratorExtensionBulkConfigureTableSettingsUseCase,
    mocks: [
      provide(ExtensionRepository, extensions),
      provide(ExtensionWorkspaceStateRepository, states),
      provide(RowAccessGuardService, {
        getGuard: () => {
          if (options.registered === false) return null
          return guard
        },
      }),
      provide(TableRepository, {
        activeDetail: async (id: string) => {
          if (!tables.includes(id)) return null
          return { _id: id }
        },
      }),
    ],
  })
  return { extensions, states, useCase }
}

async function stateIn(
  states: ExtensionWorkspaceStateMemoryRepository,
  extension: Extension,
): Promise<unknown> {
  const { tableScope, tableSettings } = (
    await states.findFor(extension)
  ).snapshot()
  return { tableScope, tableSettings }
}

describe('extensions > bulk-configure-table-settings', () => {
  it('stores the checked settings and binds the applied tables', async () => {
    const { extensions, states, useCase } = world()
    const extension = seedExtension(extensions, {
      ...ROW_GUARD_MANIFEST,
      tableScope: { mode: 'specific', tableIds: ['t0'] },
    })

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: extension.id,
      tableSettings: { t1: { a: 1 }, t2: { a: 2 } },
    })

    expect(result.value).toEqual({ applied: 2, skipped: 0, errors: [] })
    expect(await stateIn(states, extension)).toEqual({
      tableScope: { mode: 'specific', tableIds: ['t0', 't1', 't2'] },
      tableSettings: {
        t1: { a: 1, normalized: true },
        t2: { a: 2, normalized: true },
      },
    })
  })

  it('skips missing tables and refused settings; a refused bind keeps its settings', async () => {
    const { extensions, states, useCase } = world()
    const extension = seedExtension(extensions, ROW_GUARD_MANIFEST)

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: extension.id,
      tableSettings: {
        missing: {},
        t1: { bad: true },
        refuses: {},
        t2: {},
      },
    })

    expect(result.value).toEqual({
      applied: 1,
      skipped: 3,
      errors: [
        'tableId=missing: tabela não encontrada',
        'tableId=t1: settings invalidas',
        'tableId=refuses: Acesso negado',
      ],
    })
    // The settings are written before the bind, and the refused bind keeps
    // them: out of the scope, so binding `t2` drops them.
    expect(await stateIn(states, extension)).toEqual({
      tableScope: { mode: 'specific', tableIds: ['t2'] },
      tableSettings: { t2: { normalized: true } },
    })
  })

  it('without an applied table the scope stays as it was', async () => {
    const { extensions, states, useCase } = world()
    const extension = seedExtension(extensions, ROW_GUARD_MANIFEST)

    await useCase.execute({
      locale: 'pt-BR',
      _id: extension.id,
      tableSettings: { refuses: {} },
    })

    expect(await stateIn(states, extension)).toEqual({
      tableScope: { mode: 'none', tableIds: [] },
      tableSettings: { refuses: { normalized: true } },
    })
  })

  it('answers 404 for a missing extension', async () => {
    const { useCase } = world()

    expect(
      (
        await useCase.execute({
          locale: 'pt-BR',
          _id: 'missing',
          tableSettings: {},
        })
      ).value,
    ).toMatchObject({ status: 404, code: 'EXTENSION_NOT_FOUND' })
  })

  it('answers 400 for a module and for a plugin that is not a row guard', async () => {
    const { extensions, useCase } = world()
    const module = seedExtension(extensions, {
      ...ROW_GUARD_MANIFEST,
      type: EXTENSION_TYPE.MODULE,
    })
    const plugin = seedExtension(extensions, { extensionId: 'other' })

    for (const extension of [module, plugin]) {
      expect(
        (
          await useCase.execute({
            locale: 'pt-BR',
            _id: extension.id,
            tableSettings: {},
          })
        ).value,
      ).toMatchObject({ status: 400, code: 'TABLE_SCOPE_NOT_APPLICABLE' })
    }
  })

  it('answers 400 when the guard is not registered', async () => {
    const { extensions, useCase } = world({ registered: false })
    const extension = seedExtension(extensions, ROW_GUARD_MANIFEST)

    expect(
      (
        await useCase.execute({
          locale: 'pt-BR',
          _id: extension.id,
          tableSettings: {},
        })
      ).value,
    ).toMatchObject({ status: 400, code: 'GUARD_NOT_REGISTERED' })
  })
})
