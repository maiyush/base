import type { Permission as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const PERMISSION_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Permission',
  collection: 'permissions',
  scoped: false,
  softDelete: true,
  fields: {
    name: { kind: 'string', required: true },
    slug: { kind: 'string', required: true },
    description: { kind: 'string', default: null },
  },
  indexes: [],
})
