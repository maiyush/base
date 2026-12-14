import type { RowFileBatch as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

import { JOB_SESSION_FIELDS, JOB_SESSION_INDEXES } from './_shared'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const ROW_FILE_BATCH_MODEL = ModelRegistry.defineModel<Core>({
  name: 'RowFileBatch',
  collection: 'row-file-batches',
  scoped: true,
  softDelete: true,
  fields: {
    table: { kind: 'objectId', required: true, ref: 'Table' },
    archiveStorage: { kind: 'objectId', default: null, ref: 'Storage' },
    entries: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          path: { kind: 'string', default: null },
          storage: { kind: 'objectId', default: null, ref: 'Storage' },
          name: { kind: 'string', required: true },
          title: { kind: 'string', default: '' },
        },
      },
      default: [],
    },
    titleFieldId: { kind: 'objectId', default: null, ref: 'Field' },
    fileFieldId: { kind: 'objectId', default: null, ref: 'Field' },
    categoryFieldId: { kind: 'objectId', default: null, ref: 'Field' },
    categoryIds: { kind: 'array', of: { kind: 'string' }, default: [] },
    owner: JOB_SESSION_FIELDS.owner,
    status: JOB_SESSION_FIELDS.status,
    jobId: JOB_SESSION_FIELDS.jobId,
    idempotencyKey: { kind: 'string', default: null },
    counters: JOB_SESSION_FIELDS.counters,
    failures: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          name: { kind: 'string', required: true },
          reason: { kind: 'string', required: true },
        },
      },
      default: [],
    },
    committedAt: JOB_SESSION_FIELDS.committedAt,
  },
  indexes: [
    ...JOB_SESSION_INDEXES,
    // One batch per owner and key: two simultaneous commits of one `Idempotency-Key`
    // cannot both create it (`backend.md` §4.11, #242). Partial: a batch without key
    // (the `.zip` path, an old client) is not in it.
    {
      keys: { owner: 1, idempotencyKey: 1 },
      options: {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: 'string' } },
        name: 'uniq_owner_idempotency_key',
      },
    },
  ],
})
