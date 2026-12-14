import { ModelRegistry } from '#core/define-model'
import type { ImportPlan } from '#extensions/core/tools/installation-import/ir.types'

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const IMPORT_PLAN_MODEL = ModelRegistry.defineModel<ImportPlan>({
  name: 'ImportPlan',
  collection: 'import-plans',
  scoped: false,
  softDelete: true,
  fields: {
    sourceConnectionId: {
      kind: 'objectId',
      required: true,
      ref: 'ImportConnection',
    },
    targetWorkspace: { kind: 'objectId', default: null, ref: 'Workspace' },
    mode: { kind: 'string', required: true, default: 'merge', enum: ['merge'] },
    errorThreshold: { kind: 'number', required: true, default: 50 },
    tables: { kind: 'mixed', default: (): unknown[] => [] },
    owner: { kind: 'objectId', default: null, ref: 'User' },
    suggestions: {
      kind: 'mixed',
      default: (): Record<string, unknown> => ({}),
    },
  },
  indexes: [],
})
