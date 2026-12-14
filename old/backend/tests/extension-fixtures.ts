import { EXTENSION_TYPE, EXTENSION_TABLE_SCOPE_MODE } from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'

import type { ExtensionProps } from '#domain/extension/extension.entity'
import { Extension } from '#domain/extension/extension.entity'
import type { ExtensionMemoryRepository } from '#repositories/extension/extension.memory.repository'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import type { ExtensionWorkspaceStateMemoryRepository } from '#repositories/extension-workspace-state/extension-workspace-state.memory.repository'
import { ExtensionWorkspaceStateRepository } from '#repositories/extension-workspace-state/extension-workspace-state.repository'
import { TableRepository } from '#repositories/table/table.repository'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import { provide } from '#tests/di-fixtures'

/**
 * A catalog entry in the memory repository, as the loader would have left
 * it: an available plugin, disabled and unbound, unless `overrides` say so.
 */
export function seedExtension(
  extensions: ExtensionMemoryRepository,
  overrides: Partial<ExtensionProps> = {},
): Extension {
  const props: ExtensionProps = {
    id: extensions.nextId(),
    pkg: 'apps',
    type: EXTENSION_TYPE.PLUGIN,
    extensionId: 'hello',
    name: 'Hello',
    description: null,
    version: '1.0.0',
    author: null,
    icon: null,
    image: null,
    slots: [],
    route: null,
    configRoute: null,
    submenu: null,
    enabled: false,
    available: true,
    tableScope: { mode: EXTENSION_TABLE_SCOPE_MODE.NONE, tableIds: [] },
    tableSettings: {},
    manifestSnapshot: {},
    requires: {},
    permissions: { view: [] },
    trashed: false,
    trashedAt: null,
    createdAt: new Date('2026-10-16T12:00:00Z'),
    updatedAt: null,
    ...overrides,
  }
  extensions.seed(props)
  return Extension.restore(props)
}

/** A plugin that declares itself a row access guard in the manifest. */
export const ROW_GUARD_MANIFEST = {
  manifestSnapshot: { placement: { kind: 'row-access-guard' } },
} satisfies Partial<ExtensionProps>

/**
 * The real `ExtensionStateService` over the memory repositories. The tables
 * are another module: `existingTableIds` answers which still exist.
 */
export function extensionStateFor(
  extensions: ExtensionMemoryRepository,
  states: ExtensionWorkspaceStateMemoryRepository,
  existingTableIds: ReadonlyArray<string> = [],
): ExtensionStateService {
  return configureServiceTest({
    service: ExtensionStateService,
    mocks: [
      provide(ExtensionRepository, extensions),
      provide(ExtensionWorkspaceStateRepository, states),
      provide(TableRepository, {
        existingIds: async (ids: string[]): Promise<Set<string>> =>
          new Set(ids.filter((id) => existingTableIds.includes(id))),
      }),
    ],
  })
}
