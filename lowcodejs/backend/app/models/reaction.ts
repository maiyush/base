import { REACTION_TYPE } from '@lowcodejs/shared'
import type { Reaction as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const REACTION_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Reaction',
  collection: 'reactions',
  scoped: true,
  softDelete: true,
  fields: {
    user: { kind: 'objectId', ref: 'User' },
    type: {
      kind: 'string',
      required: true,
      default: REACTION_TYPE.LIKE,
      enum: Object.values(REACTION_TYPE),
    },
  },
  indexes: [{ keys: { workspace: 1 } }],
})
