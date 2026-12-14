import type { Workspace as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const WORKSPACE_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Workspace',
  collection: 'workspaces',
  scoped: false,
  softDelete: true,
  fields: {
    name: { kind: 'string', required: true },
    slug: { kind: 'string', required: true },
    description: { kind: 'string', default: null },
    logo: { kind: 'objectId', ref: 'Storage' },
    dataDatabase: { kind: 'string', required: true },
    storagePrefix: { kind: 'string', default: '' },
    isDefault: { kind: 'boolean', default: false },
    owner: { kind: 'objectId', required: true, ref: 'User' },
  },
  indexes: [
    { keys: { slug: 1 }, options: { unique: true } },
    {
      keys: { isDefault: 1 },
      options: { unique: true, partialFilterExpression: { isDefault: true } },
    },
  ],
})
