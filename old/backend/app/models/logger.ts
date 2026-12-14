import { LOGGER_ACTION_TYPE, LOGGER_OBJECT_TYPE } from '@lowcodejs/shared'
import type { Logger as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const LOGGER_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Logger',
  collection: 'logs',
  scoped: true,
  softDelete: false,
  fields: {
    url: { kind: 'string', required: true },
    user: { kind: 'objectId', default: null, ref: 'User' },
    action: {
      kind: 'string',
      required: true,
      enum: Object.values(LOGGER_ACTION_TYPE),
    },
    object: {
      kind: 'string',
      required: true,
      enum: Object.values(LOGGER_OBJECT_TYPE),
    },
    object_id: { kind: 'string', default: null },
    content: { kind: 'mixed', default: null },
    creator: { kind: 'objectId', default: null, ref: 'User' },
    updater: { kind: 'objectId', default: null, ref: 'User' },
    objectCreatedAt: { kind: 'date', default: null },
    objectUpdatedAt: { kind: 'date', default: null },
  },
  indexes: [
    { keys: { workspace: 1 } },
    { keys: { workspace: 1, createdAt: -1 } },
  ],
})
