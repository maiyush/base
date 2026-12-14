import { ModelRegistry } from '#core/define-model'
import type { ImportJob } from '#extensions/core/tools/installation-import/ir.types'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const IMPORT_JOB_MODEL = ModelRegistry.defineModel<ImportJob>({
  name: 'ImportJob',
  collection: 'import-jobs',
  scoped: true,
  softDelete: false,
  fields: {
    planId: { kind: 'objectId', required: true, ref: 'ImportPlan' },
    userId: { kind: 'objectId', required: true, ref: 'User' },
    status: {
      kind: 'string',
      required: true,
      default: 'queued',
      enum: ['queued', 'running', 'completed', 'failed'],
    },
    phase: { kind: 'string', default: 'queued' },
    currentTable: { kind: 'string', default: null },
    processed: { kind: 'number', default: 0 },
    total: { kind: 'number', default: 0 },
    imported: { kind: 'number', default: 0 },
    tablesCreated: { kind: 'array', of: { kind: 'string' }, default: [] },
    fieldsCreated: { kind: 'array', of: { kind: 'string' }, default: [] },
    // `failures`, and not `errors` (a reserved path inherited from Mongoose); the
    // HTTP response keeps exposing `errors`.
    failures: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          table: { kind: 'string', required: true },
          sourceId: { kind: 'string', default: null },
          field: { kind: 'string', default: null },
          message: { kind: 'string', required: true },
        },
      },
      default: [],
    },
    errorCount: { kind: 'number', default: 0 },
    startedAt: { kind: 'date', default: null },
    finishedAt: { kind: 'date', default: null },
  },
  indexes: [{ keys: { workspace: 1 } }],
})
