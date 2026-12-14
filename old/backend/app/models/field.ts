import {
  RELATIONSHIP_SIDE,
  FIELD_FORMAT,
  FIELD_TYPE,
  PERMISSION_TARGET,
  SORT_DIRECTION,
} from '@lowcodejs/shared'
import type { Field as Core } from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'

import { PermissionBindingModel } from './_shared'
import { ID_SLUG_REF } from './relationship-definition'

/** The stored category tree check of a field. */
class FieldCategoryCheck {
  /**
   * The custom validator of the `category` and `children` schema: each item is
   * `{ id, label, children[] }`. `null` and an empty list are fine. It came from Mongoose
   * (`validate: { validator: validateCategory }`) and had been left out of the
   * definition — Zod covers the route, but script, extension and seeder write
   * straight to the store.
   */
  static readonly validateCategory = (value: unknown): string | null => {
    if (value === null || value === undefined) return null
    if (!Array.isArray(value)) return 'category deve ser uma lista'
    const valid = value.every((item: unknown) => {
      if (typeof item !== 'object' || item === null) return false
      return (
        'id' in item &&
        typeof item.id === 'string' &&
        'label' in item &&
        typeof item.label === 'string' &&
        'children' in item &&
        Array.isArray(item.children)
      )
    })
    if (valid) return null
    return 'children deve ser um array de objetos com estrutura {id, label, children}'
  }
}

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const FIELD_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Field',
  collection: 'fields',
  scoped: true,
  softDelete: true,
  fields: {
    name: { kind: 'string', required: true },
    slug: { kind: 'string' },
    type: {
      kind: 'string',
      required: true,
      default: FIELD_TYPE.TEXT_SHORT,
      enum: Object.values(FIELD_TYPE),
    },
    required: { kind: 'boolean', default: false },
    multiple: { kind: 'boolean', required: true, default: false },
    format: {
      kind: 'string',
      default: null,
      enum: Object.values(FIELD_FORMAT),
    },
    validations: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          rule: { kind: 'string', required: true },
          config: {
            kind: 'mixed',
            default: (): Record<string, unknown> => ({}),
          },
        },
      },
      default: [],
    },
    showInFilter: { kind: 'boolean', default: false },
    // A snapshot of what the trash turns off; see `Field.trashedConfig`.
    trashedConfig: { kind: 'mixed', default: null },
    showInParentList: { kind: 'boolean', default: false },
    visibleInParentList: { kind: 'boolean', default: false },
    permissions: {
      kind: 'subdocument',
      default: null,
      fields: {
        list: PermissionBindingModel.permissionBindingSpec(
          PERMISSION_TARGET.PUBLIC,
        ),
        form: PermissionBindingModel.permissionBindingSpec(
          PERMISSION_TARGET.PUBLIC,
        ),
        detail: PermissionBindingModel.permissionBindingSpec(
          PERMISSION_TARGET.PUBLIC,
        ),
      },
    },
    widthInForm: { kind: 'number', default: 50 },
    widthInList: { kind: 'number', default: 10 },
    widthInDetail: { kind: 'number', default: 50 },
    visibleChipsLimit: { kind: 'number', default: null },
    locked: { kind: 'boolean', default: false },
    native: { kind: 'boolean', default: false },
    label: {
      kind: 'subdocument',
      default: null,
      fields: {
        list: { kind: 'string', default: null },
        filter: { kind: 'string', default: null },
        form: { kind: 'string', default: null },
        detail: { kind: 'string', default: null },
      },
    },
    defaultValue: { kind: 'mixed', default: null },
    tip: { kind: 'string', default: null },
    htmlContent: { kind: 'string', default: null },
    relationship: {
      kind: 'subdocument',
      default: null,
      fields: {
        table: ID_SLUG_REF,
        field: ID_SLUG_REF,
        order: {
          kind: 'string',
          default: 'asc',
          enum: Object.values(SORT_DIRECTION),
        },
        customLabel: { kind: 'boolean', default: false },
        labelParts: {
          kind: 'array',
          of: {
            kind: 'subdocument',
            fields: {
              path: { kind: 'string', required: true },
              label: { kind: 'string', default: null },
            },
          },
          default: [],
        },
        labelSeparator: { kind: 'string', default: ' - ' },
        visible: { kind: 'boolean', default: true },
        relationshipId: {
          kind: 'objectId',
          default: null,
          ref: 'RelationshipDefinition',
        },
        side: {
          kind: 'string',
          default: null,
          enum: Object.values(RELATIONSHIP_SIDE),
        },
        formMode: {
          kind: 'string',
          default: 'select',
          enum: ['select', 'manage'],
        },
        onDelete: { kind: 'string', default: null },
        mirror: {
          kind: 'subdocument',
          default: null,
          fields: {
            multiple: { kind: 'boolean', default: false },
            visible: { kind: 'boolean', default: true },
            label: { kind: 'string', default: null },
          },
        },
        max: { kind: 'number', default: null },
      },
    },
    dropdown: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          id: { kind: 'string', required: true },
          label: { kind: 'string', required: true },
          color: { kind: 'string', default: null },
          sortField: { kind: 'string', default: null },
          sortDirection: {
            kind: 'string',
            default: null,
            enum: Object.values(SORT_DIRECTION),
          },
        },
      },
      default: null,
    },
    allowCustomDropdownOptions: { kind: 'boolean', default: false },
    allowCreateRelationshipRecords: { kind: 'boolean', default: false },
    fillWithCurrentUserWhenEmpty: { kind: 'boolean', default: false },
    fillWithCurrentUserGroupsWhenEmpty: { kind: 'boolean', default: false },
    category: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          id: { kind: 'string', required: true },
          label: { kind: 'string', required: true },
          // The tree's "not selectable". Without the declaration the subdocument
          // `strict` discarded the key at the root (the children are `mixed` and
          // kept it): the first-level item never stayed locked.
          selectable: { kind: 'boolean' },
          // Who sees and who edits the folder items (Documents layout).
          // `mixed` for the same reason as `selectable`: without the
          // declaration the subdocument `strict` dropped the key at the root.
          permissions: { kind: 'mixed' },
          children: {
            kind: 'array',
            of: { kind: 'mixed' },
            default: [],
            validate: FieldCategoryCheck.validateCategory,
          },
        },
      },
      default: null,
      validate: FieldCategoryCheck.validateCategory,
    },
    group: {
      kind: 'subdocument',
      default: null,
      fields: {
        _id: { kind: 'objectId', default: null },
        slug: { kind: 'string', default: null },
      },
    },
  },
  indexes: [
    { keys: { workspace: 1 } },
    { keys: { 'relationship.table._id': 1, trashed: 1 } },
  ],
  // The `toJSON` `transform` from before: an old field without the key comes out `null`,
  // like the new field, and not missing — the client compares with `null`.
  derive: (doc) => ({
    dropdown: doc.dropdown ?? null,
    category: doc.category ?? null,
  }),
})
