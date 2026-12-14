/**
 * Pieces of definition that more than one model repeats. Only `FieldSpec`/`IndexSpec`:
 * no `defineModel` here, so nothing enters `MODEL_REGISTRY`.
 */

import { PERMISSION_TARGET, JOB_STATUS } from '@lowcodejs/shared'
import type { ValueOf } from '@lowcodejs/shared'

import type { FieldSpec, IndexSpec } from '#core/define-model'

/** The stored shape of a permission binding, shared by the models that keep one. */
export class PermissionBindingModel {
  /**
   * The fields of a permission binding (`PermissionBinding`): the target and the
   * group. The target default belongs to whoever declares: a table is born `NOBODY`, field and
   * menu `PUBLIC`.
   */
  static readonly permissionBindingFields = (
    defaultKind: ValueOf<typeof PERMISSION_TARGET>,
  ): Record<'kind' | 'group', FieldSpec> => {
    return {
      kind: {
        kind: 'string',
        default: defaultKind,
        enum: Object.values(PERMISSION_TARGET),
      },
      group: { kind: 'objectId', default: null, ref: 'UserGroup' },
    }
  }

  /** A permission binding as a subdocument, without its own default. */
  static readonly permissionBindingSpec = (
    defaultKind: ValueOf<typeof PERMISSION_TARGET>,
  ): FieldSpec => {
    return {
      kind: 'subdocument',
      fields: PermissionBindingModel.permissionBindingFields(defaultKind),
    }
  }
}

/**
 * The fields of a background job session (table import, file
 * batch). Each model cites them by key, in the position they have always
 * been: the order of the keys is that of the stored document and of OpenAPI.
 */
export const JOB_SESSION_FIELDS = {
  owner: { kind: 'objectId', required: true, ref: 'User' },
  status: {
    kind: 'string',
    required: true,
    default: JOB_STATUS.PENDING,
    enum: Object.values(JOB_STATUS),
  },
  jobId: { kind: 'string', default: null },
  counters: {
    kind: 'object',
    fields: {
      processed: { kind: 'number', default: 0 },
      total: { kind: 'number', default: 0 },
      errors: { kind: 'number', default: 0 },
    },
  },
  committedAt: { kind: 'date', default: null },
} satisfies Record<string, FieldSpec>

/** The indexes of a job session: the plane, the queue by date and the owner's. */
export const JOB_SESSION_INDEXES: readonly IndexSpec[] = [
  { keys: { workspace: 1 } },
  { keys: { workspace: 1, createdAt: 1 } },
  { keys: { workspace: 1, owner: 1, status: 1 } },
]
