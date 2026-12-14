import type { WorkspaceMember as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const WORKSPACE_MEMBER_MODEL = ModelRegistry.defineModel<Core>({
  name: 'WorkspaceMember',
  collection: 'workspace-members',
  scoped: false,
  softDelete: true,
  fields: {
    workspace: { kind: 'objectId', required: true, ref: 'Workspace' },
    user: { kind: 'objectId', required: true, ref: 'User' },
    groups: { kind: 'array', of: { kind: 'objectId', ref: 'UserGroup' } },
    invitedBy: { kind: 'objectId', ref: 'User' },
  },
  indexes: [{ keys: { workspace: 1, user: 1 }, options: { unique: true } }],
})
