import {
  TABLE_STYLE,
  FIELD_FORMAT,
  TABLE_IMPORT_EXTENSION,
  TABLE_IMPORT_ON_MISSING,
  TABLE_IMPORT_RELATION_MODE,
  TABLE_IMPORT_STEP,
  FIELD_TYPE_CONFIGURABLE_VALUES,
} from '@lowcodejs/shared'
import type { TableImport as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

import { JOB_SESSION_FIELDS, JOB_SESSION_INDEXES } from './_shared'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const TABLE_IMPORT_MODEL = ModelRegistry.defineModel<Core>({
  name: 'TableImport',
  collection: 'table-imports',
  scoped: true,
  softDelete: true,
  fields: {
    file: {
      kind: 'subdocument',
      required: true,
      fields: {
        name: { kind: 'string', required: true },
        size: { kind: 'number', required: true },
        extension: {
          kind: 'string',
          required: true,
          enum: Object.values(TABLE_IMPORT_EXTENSION),
        },
      },
    },
    storage: { kind: 'objectId', default: null, ref: 'Storage' },
    sheets: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          id: { kind: 'string', required: true },
          name: { kind: 'string', required: true },
        },
      },
      default: [],
    },
    selectedSheetId: { kind: 'string', default: null },
    delimiter: { kind: 'string', default: null },
    encoding: { kind: 'string', default: 'utf-8' },
    headerRowIndex: { kind: 'number', default: 0 },
    totalRows: { kind: 'number', default: 0 },
    owner: JOB_SESSION_FIELDS.owner,
    status: JOB_SESSION_FIELDS.status,
    step: {
      kind: 'string',
      default: null,
      enum: Object.values(TABLE_IMPORT_STEP),
    },
    jobId: JOB_SESSION_FIELDS.jobId,
    listName: { kind: 'string', default: null },
    style: {
      kind: 'string',
      default: null,
      enum: Object.values(TABLE_STYLE),
    },
    columns: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          index: { kind: 'number', required: true },
          name: { kind: 'string', required: true },
          type: {
            kind: 'string',
            required: true,
            enum: FIELD_TYPE_CONFIGURABLE_VALUES,
          },
          format: {
            kind: 'string',
            default: null,
            enum: Object.values(FIELD_FORMAT),
          },
          included: { kind: 'boolean', default: true },
          multiple: { kind: 'boolean', default: false },
          normalizeCase: { kind: 'boolean', default: true },
          delimiter: { kind: 'string', default: null },
          options: {
            kind: 'array',
            of: {
              kind: 'subdocument',
              fields: {
                label: { kind: 'string', required: true },
                values: { kind: 'array', of: { kind: 'string' }, default: [] },
              },
            },
            default: [],
          },
          relation: {
            kind: 'subdocument',
            default: null,
            fields: {
              mode: {
                kind: 'string',
                required: true,
                enum: Object.values(TABLE_IMPORT_RELATION_MODE),
              },
              targetTableId: { kind: 'objectId', default: null, ref: 'Table' },
              targetTableName: { kind: 'string', default: null },
              matchFieldId: { kind: 'objectId', default: null, ref: 'Field' },
              onMissing: {
                kind: 'string',
                required: true,
                default: TABLE_IMPORT_ON_MISSING.CREATE,
                enum: Object.values(TABLE_IMPORT_ON_MISSING),
              },
            },
          },
        },
      },
      default: [],
    },
    table: { kind: 'objectId', default: null, ref: 'Table' },
    counters: JOB_SESSION_FIELDS.counters,
    // `failures`, and not `errors`: `errors` was a reserved Mongoose pathname
    // (it collided with `Document.errors`), and the name stayed.
    failures: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          row: { kind: 'number', required: true },
          column: { kind: 'string', default: null },
          value: { kind: 'string', default: null },
          reason: { kind: 'string', required: true },
        },
      },
      default: [],
    },
    committedAt: JOB_SESSION_FIELDS.committedAt,
  },
  indexes: JOB_SESSION_INDEXES,
})
