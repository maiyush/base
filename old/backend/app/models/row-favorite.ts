import type { RowFavorite as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const ROW_FAVORITE_MODEL = ModelRegistry.defineModel<Core>({
  name: 'RowFavorite',
  collection: 'row-favorites',
  scoped: true,
  // Unmarking deletes: the mark has no trash.
  softDelete: false,
  fields: {
    user: { kind: 'objectId', required: true, ref: 'User' },
    table: { kind: 'objectId', required: true, ref: 'Table' },
    row: { kind: 'string', required: true },
  },
  indexes: [
    {
      keys: { workspace: 1, user: 1, table: 1, row: 1 },
      options: { unique: true },
    },
  ],
})
