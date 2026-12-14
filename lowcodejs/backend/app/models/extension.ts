import { EXTENSION_TYPE, EXTENSION_TABLE_SCOPE_MODE } from '@lowcodejs/shared'
import type { Extension as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'
import type { FieldSpec } from '#core/define-model'

/**
 * The per-table scope of an extension: in the catalog it is the factory default, in the
 * per-environment state it is the operator's decision. The same shape in both.
 */
export const EXTENSION_TABLE_SCOPE_FIELDS: Readonly<
  Record<'tableScope' | 'tableSettings', FieldSpec>
> = {
  tableScope: {
    kind: 'object',
    fields: {
      mode: {
        kind: 'string',
        default: EXTENSION_TABLE_SCOPE_MODE.NONE,
        enum: Object.values(EXTENSION_TABLE_SCOPE_MODE),
      },
      tableIds: { kind: 'array', of: { kind: 'string' }, default: [] },
    },
  },
  tableSettings: {
    kind: 'mixed',
    default: (): Record<string, unknown> => ({}),
  },
}

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const EXTENSION_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Extension',
  collection: 'extensions',
  scoped: false,
  softDelete: true,
  fields: {
    pkg: { kind: 'string', required: true },
    type: {
      kind: 'string',
      required: true,
      enum: Object.values(EXTENSION_TYPE),
    },
    extensionId: { kind: 'string', required: true },
    name: { kind: 'string', required: true },
    description: { kind: 'string', default: null },
    version: { kind: 'string', required: true },
    author: { kind: 'string', default: null },
    icon: { kind: 'string', default: null },
    image: { kind: 'string', default: null },
    slots: { kind: 'array', of: { kind: 'string' }, default: [] },
    route: { kind: 'string', default: null },
    configRoute: { kind: 'string', default: null },
    submenu: { kind: 'string', default: null },
    enabled: { kind: 'boolean', default: false },
    available: { kind: 'boolean', default: true },
    ...EXTENSION_TABLE_SCOPE_FIELDS,
    manifestSnapshot: {
      kind: 'mixed',
      default: (): Record<string, unknown> => ({}),
    },
    requires: { kind: 'mixed', default: (): Record<string, unknown> => ({}) },
    permissions: {
      kind: 'object',
      fields: {
        view: { kind: 'array', of: { kind: 'string' }, default: [] },
      },
    },
  },
  indexes: [
    { keys: { pkg: 1, type: 1, extensionId: 1 }, options: { unique: true } },
    { keys: { enabled: 1, type: 1 } },
    { keys: { slots: 1, enabled: 1 } },
  ],
})
