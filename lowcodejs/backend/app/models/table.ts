import {
  PERMISSION_TARGET,
  SORT_DIRECTION,
  TABLE_PROFILE,
  TABLE_STYLE,
  TABLE_TYPE,
  TablePresets,
} from '@lowcodejs/shared'
import type {
  GoogleDriveFields,
  LayoutFields,
  Table as Core,
} from '@lowcodejs/shared'

import { ModelRegistry } from '#core/define-model'
import type { FieldSpec } from '#core/define-model'

import { PermissionBindingModel } from './_shared'

/**
 * The 10 actions bindable by binding, in the stored order: the keys of
 * `TablePresets.defaultPermissions` (CREATE/REMOVE_TABLE are a group capability),
 * read from there so the two lists do not diverge.
 */
const TABLE_BINDING_ACTIONS: ReadonlyArray<string> = Object.keys(
  TablePresets.defaultPermissions(null),
)

/** A table script (`onLoad`, `beforeSave`, `afterSave`). */
const SCRIPT_SLOT: FieldSpec = {
  kind: 'object',
  fields: {
    code: { kind: 'string', default: null },
  },
}

/** The `layoutFields` fields; the subdocument default is each one at `null`. */
const LAYOUT_FIELDS: Readonly<Record<keyof LayoutFields, FieldSpec>> = {
  title: { kind: 'string', default: null },
  description: { kind: 'string', default: null },
  cover: { kind: 'string', default: null },
  category: { kind: 'string', default: null },
  startDate: { kind: 'string', default: null },
  endDate: { kind: 'string', default: null },
  color: { kind: 'string', default: null },
  participants: { kind: 'string', default: null },
  reminder: { kind: 'string', default: null },
}

/** The `googleDriveFields` fields; the subdocument default is each one at `null`. */
const GOOGLE_DRIVE_FIELDS: Readonly<
  Record<keyof GoogleDriveFields, FieldSpec>
> = {
  name: { kind: 'string', default: null },
  mimeType: { kind: 'string', default: null },
  owner: { kind: 'string', default: null },
  modifiedTime: { kind: 'string', default: null },
  link: { kind: 'string', default: null },
  thumbnail: { kind: 'string', default: null },
}

/** The stored shape, for the driver: OpenAPI, indexes, cast and scope. */
export const TABLE_MODEL = ModelRegistry.defineModel<Core>({
  name: 'Table',
  collection: 'tables',
  scoped: true,
  softDelete: true,
  fields: {
    _schema: { kind: 'mixed' },
    name: { kind: 'string', required: true },
    description: { kind: 'string', default: null },
    logo: { kind: 'objectId', default: null, ref: 'Storage' },
    slug: { kind: 'string', required: true },
    fields: { kind: 'array', of: { kind: 'objectId', ref: 'Field' } },
    type: {
      kind: 'string',
      default: TABLE_TYPE.TABLE,
      enum: Object.values(TABLE_TYPE),
    },
    style: {
      kind: 'string',
      default: TABLE_STYLE.LIST,
      enum: Object.values(TABLE_STYLE),
    },
    owner: { kind: 'objectId', required: true, ref: 'User' },
    permissions: {
      kind: 'subdocument',
      default: null,
      fields: Object.fromEntries(
        TABLE_BINDING_ACTIONS.map((action) => [
          action,
          PermissionBindingModel.permissionBindingSpec(
            PERMISSION_TARGET.NOBODY,
          ),
        ]),
      ),
    },
    members: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        fields: {
          user: { kind: 'objectId', required: true, ref: 'User' },
          profile: {
            kind: 'string',
            default: TABLE_PROFILE.VIEWER,
            enum: Object.values(TABLE_PROFILE),
          },
        },
      },
      default: [],
    },
    fieldOrderList: { kind: 'array', of: { kind: 'string' }, default: [] },
    fieldOrderForm: { kind: 'array', of: { kind: 'string' }, default: [] },
    fieldOrderFilter: { kind: 'array', of: { kind: 'string' }, default: [] },
    fieldOrderDetail: { kind: 'array', of: { kind: 'string' }, default: [] },
    methods: {
      kind: 'subdocument',
      default: {
        onLoad: { code: null },
        beforeSave: { code: null },
        afterSave: { code: null },
      },
      fields: {
        onLoad: SCRIPT_SLOT,
        beforeSave: SCRIPT_SLOT,
        afterSave: SCRIPT_SLOT,
      },
    },
    groups: {
      kind: 'array',
      of: {
        kind: 'subdocument',
        withId: true,
        timestamps: true,
        fields: {
          slug: { kind: 'string', required: true },
          name: { kind: 'string', required: true },
          fields: { kind: 'array', of: { kind: 'objectId', ref: 'Field' } },
          _schema: {
            kind: 'mixed',
            default: (): Record<string, unknown> => ({}),
          },
        },
      },
      default: [],
    },
    // `null` is a legitimate value (no sorting: a new table, or the sorting field
    // went away); as `object` the serialization swapped the null for
    // `{ field: null, direction: null }`.
    order: {
      kind: 'subdocument',
      default: null,
      fields: {
        field: { kind: 'string', default: null },
        direction: {
          kind: 'string',
          default: null,
          enum: Object.values(SORT_DIRECTION),
        },
      },
    },
    layoutFields: {
      kind: 'subdocument',
      default: Object.fromEntries(
        Object.keys(LAYOUT_FIELDS).map((key) => [key, null]),
      ),
      fields: LAYOUT_FIELDS,
    },
    googleDriveFields: {
      kind: 'subdocument',
      default: Object.fromEntries(
        Object.keys(GOOGLE_DRIVE_FIELDS).map((key) => [key, null]),
      ),
      fields: GOOGLE_DRIVE_FIELDS,
    },
    rowSlugFieldId: { kind: 'objectId', default: null, ref: 'Field' },
  },
  indexes: [
    { keys: { workspace: 1 } },
    { keys: { slug: 1, trashed: 1 } },
    // One live table per slug in the environment: the use-case `slugInUse` is a
    // read before the insert, and two simultaneous `POST /tables` passed
    // both. Partial because the trash may keep the same slug as an
    // active one (clone and restore check only the active one). A database with a live duplicate
    // does not create the index and the boot only records it in the log (`ensure-indexes`).
    {
      keys: { workspace: 1, slug: 1 },
      options: {
        unique: true,
        partialFilterExpression: { trashed: false },
        name: 'uniq_workspace_slug',
      },
    },
  ],
})
