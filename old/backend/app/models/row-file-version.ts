import type { RowFileVersion as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const ROW_FILE_VERSION_MODEL = ModelRegistry.defineModel<Core>({
  name: 'RowFileVersion',
  collection: 'row-file-versions',
  scoped: true,
  // Restoring takes the version off the list: it becomes the row's file again.
  softDelete: false,
  fields: {
    table: { kind: 'objectId', required: true, ref: 'Table' },
    row: { kind: 'string', required: true },
    field: { kind: 'objectId', required: true, ref: 'Field' },
    storage: { kind: 'objectId', required: true, ref: 'Storage' },
    author: { kind: 'objectId', default: null, ref: 'User' },
  },
  indexes: [
    { keys: { workspace: 1, table: 1, row: 1, field: 1, createdAt: -1 } },
  ],
})
