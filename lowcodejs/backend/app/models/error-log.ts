import type { ErrorLog as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const ERROR_LOG_MODEL = ModelRegistry.defineModel<Core>({
  name: 'ErrorLog',
  collection: 'error_logs',
  scoped: true,
  softDelete: false,
  fields: {
    statusCode: { kind: 'number', required: true },
    message: { kind: 'string', required: true },
    cause: { kind: 'string', default: null },
    method: { kind: 'string', required: true },
    url: { kind: 'string', required: true },
    user: { kind: 'objectId', default: null, ref: 'User' },
    errors: { kind: 'mixed', default: null },
    resolved: { kind: 'boolean', required: true, default: false },
    resolvedAt: { kind: 'date', default: null },
  },
  indexes: [
    { keys: { workspace: 1 } },
    { keys: { createdAt: -1 } },
    { keys: { statusCode: 1, createdAt: -1 } },
    { keys: { resolved: 1, createdAt: -1 } },
  ],
})
