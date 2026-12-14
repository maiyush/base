import { BPM_ACTIONS, BPM_SERVICE_KINDS } from '@lowcodejs/shared'
import type { Merge } from '@lowcodejs/shared'
import type { ObjectId } from 'mongodb'

import { ModelRegistry } from '#core/define-model'
import {
  BPM_ELEMENT_TYPES,
  BPM_METHOD_KEYS,
} from '#extensions/core/tools/bpm-modeler/bpm-process.types'
import type {
  BpmElement,
  BpmMethodKey,
  BpmProcess,
} from '#extensions/core/tools/bpm-modeler/bpm-process.types'

/**
 * The element as it is stored: `config` and the mapping fields may be
 * missing in the old document, and the cast stores `tableId` as ObjectId.
 * The Mongo repository normalizes it to `BpmElement`.
 */
export type BpmStoredElement = Merge<
  Omit<BpmElement, 'config' | 'methodKey' | 'mappedAt'>,
  {
    config?: Partial<
      Merge<BpmElement['config'], { tableId: ObjectId | string | null }>
    >
    methodKey?: BpmMethodKey | null
    mappedAt?: Date | null
  }
>

/** The process as the collection returns it (`collection().findOne`). */
export type BpmProcessDocument = Merge<
  Omit<BpmProcess, '_id' | 'owner' | 'elements'>,
  { _id: ObjectId; owner: ObjectId; elements: BpmStoredElement[] }
>

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const BPM_PROCESS_MODEL = ModelRegistry.defineModel<BpmProcess>({
  name: 'BpmProcess',
  collection: 'bpm_processes',
  scoped: true,
  softDelete: true,
  fields: {
    title: { kind: 'string', required: true },
    xml: { kind: 'string', required: true },
    owner: { kind: 'objectId', required: true, ref: 'User' },
    elements: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          bpmnId: { kind: 'string', required: true },
          type: {
            kind: 'string',
            required: true,
            enum: [...BPM_ELEMENT_TYPES],
          },
          name: { kind: 'string', default: '' },
          enabled: { kind: 'boolean', default: true },
          config: {
            kind: 'object',
            fields: {
              tableId: { kind: 'objectId', default: null, ref: 'Table' },
              tableSlug: { kind: 'string', default: null },
              action: {
                kind: 'string',
                default: null,
                enum: [...BPM_ACTIONS],
              },
              formSchema: { kind: 'mixed', default: null },
              kind: {
                kind: 'string',
                default: null,
                enum: [...BPM_SERVICE_KINDS],
              },
              sourceBpmnId: { kind: 'string', default: null },
              dmnXml: { kind: 'string', default: null },
            },
          },
          methodKey: {
            kind: 'string',
            default: null,
            enum: [...BPM_METHOD_KEYS],
          },
          mappedAt: { kind: 'date', default: null },
        },
      },
      default: [],
    },
  },
  indexes: [
    { keys: { owner: 1 } },
    { keys: { workspace: 1 } },
    { keys: { trashed: 1, createdAt: -1 } },
  ],
})
