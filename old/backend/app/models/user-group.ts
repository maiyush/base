import type { Group as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const USER_GROUP_MODEL = ModelRegistry.defineModel<Core>({
  name: 'UserGroup',
  collection: 'user-groups',
  scoped: true,
  softDelete: true,
  fields: {
    name: { kind: 'string', required: true },
    slug: { kind: 'string', required: true },
    description: { kind: 'string' },
    permissions: { kind: 'array', of: { kind: 'objectId', ref: 'Permission' } },
    encompasses: { kind: 'array', of: { kind: 'objectId', ref: 'UserGroup' } },
    grantedByDefault: {
      kind: 'array',
      of: { kind: 'objectId', ref: 'Permission' },
      hidden: true,
    },
  },
  indexes: [
    { keys: { workspace: 1 } },
    // One live group per slug: `slugInUse` is a read before the insert, and two
    // simultaneous creates passed both (`backend.md` §4.11, #242). Partial like
    // the table's; the use-case still refuses a slug held by the trash.
    {
      keys: { workspace: 1, slug: 1 },
      options: {
        unique: true,
        partialFilterExpression: { trashed: false },
        name: 'uniq_workspace_slug',
      },
    },
  ],
})
