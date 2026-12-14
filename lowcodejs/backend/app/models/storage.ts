import {
  STORAGE_LOCATION,
  STORAGE_MIGRATION_STATUS,
  STORAGE_OPTIMIZATION,
  STORAGE_STATUS,
} from '@lowcodejs/shared'
import type { Storage as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'
import { Env } from '#start/env'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const STORAGE_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Storage',
  collection: 'storage',
  scoped: true,
  softDelete: true,
  derive: (doc) => ({
    url: Env.APP_SERVER_URL.concat('/storage/').concat(String(doc.filename)),
  }),
  fields: {
    filename: { kind: 'string', required: true },
    mimetype: { kind: 'string', required: true },
    size: { kind: 'number', required: true },
    originalName: { kind: 'string', required: true },
    location: {
      kind: 'string',
      required: true,
      enum: Object.values(STORAGE_LOCATION),
    },
    migration_status: {
      kind: 'string',
      required: true,
      default: STORAGE_MIGRATION_STATUS.IDLE,
      enum: Object.values(STORAGE_MIGRATION_STATUS),
    },
    migrated_at: { kind: 'date', default: null },
    orphanedAt: { kind: 'date', default: null },
    status: {
      kind: 'string',
      required: true,
      default: STORAGE_STATUS.UPLOADED,
      enum: Object.values(STORAGE_STATUS),
    },
    uploadId: { kind: 'string', default: null },
    partSize: { kind: 'number', default: null },
    optimization: {
      kind: 'string',
      required: true,
      default: STORAGE_OPTIMIZATION.SKIPPED,
      enum: Object.values(STORAGE_OPTIMIZATION),
    },
    owner: { kind: 'objectId', default: null, ref: 'User' },
    url: { kind: 'string', virtual: true },
  },
  indexes: [
    { keys: { workspace: 1 } },
    { keys: { workspace: 1, status: 1 } },
    { keys: { workspace: 1, updatedAt: -1 } },
    { keys: { workspace: 1, trashedAt: -1 } },
    { keys: { uploadId: 1 }, options: { sparse: true } },
    { keys: { filename: 1, trashed: 1 } },
  ],
})
