import type { ExtensionWorkspaceState as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

import { EXTENSION_TABLE_SCOPE_FIELDS } from './extension'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const EXTENSION_WORKSPACE_STATE_MODEL = ModelRegistry.defineModel<Core>({
  name: 'ExtensionWorkspaceState',
  collection: 'extension-workspace-states',
  scoped: true,
  softDelete: true,
  fields: {
    extension: { kind: 'objectId', required: true, ref: 'Extension' },
    enabled: { kind: 'boolean', default: false },
    ...EXTENSION_TABLE_SCOPE_FIELDS,
  },
  indexes: [
    { keys: { workspace: 1 } },
    { keys: { workspace: 1, extension: 1 }, options: { unique: true } },
  ],
})
