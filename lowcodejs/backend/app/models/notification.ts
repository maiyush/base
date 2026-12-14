import { NOTIFICATION_TYPE } from '@lowcodejs/shared'
import type { Notification as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const NOTIFICATION_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Notification',
  collection: 'notifications',
  scoped: true,
  softDelete: true,
  fields: {
    userId: { kind: 'objectId', required: true, ref: 'User' },
    type: {
      kind: 'string',
      required: true,
      default: NOTIFICATION_TYPE.GENERIC,
      enum: Object.values(NOTIFICATION_TYPE),
    },
    title: { kind: 'string', required: true },
    body: { kind: 'string', default: null },
    action: {
      kind: 'subdocument',
      default: null,
      fields: {
        type: { kind: 'string', required: true, enum: ['route', 'url'] },
        href: { kind: 'string', required: true },
        label: { kind: 'string', default: null },
      },
    },
    source: {
      kind: 'subdocument',
      default: null,
      fields: {
        pkg: { kind: 'string', default: null },
        tableSlug: { kind: 'string', default: null },
        rowId: { kind: 'string', default: null },
        anchorId: { kind: 'string', default: null },
      },
    },
    actorUserId: { kind: 'objectId', default: null, ref: 'User' },
    read: { kind: 'boolean', default: false },
    readAt: { kind: 'date', default: null },
  },
  indexes: [
    { keys: { workspace: 1 } },
    { keys: { userId: 1, read: 1, createdAt: -1 } },
    { keys: { userId: 1, trashed: 1, createdAt: -1 } },
  ],
})
