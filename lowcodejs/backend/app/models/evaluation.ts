import type { Evaluation as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const EVALUATION_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Evaluation',
  collection: 'evaluations',
  scoped: true,
  softDelete: true,
  fields: {
    user: { kind: 'objectId', ref: 'User' },
    value: { kind: 'number', default: 0 },
  },
  indexes: [{ keys: { workspace: 1 } }],
})
