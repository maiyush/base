/**
 * Table field: type, format, validation, label and per-context permission.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { PermissionBinding } from './auth.js'
import type { Base, ValueOf } from './common.js'
import type { Merge } from '../merge.js'
import type { Table } from './table.js'
import { PERMISSION_TARGET } from '../enums/auth.js'
import { FIELD_FORMAT } from '../enums/field-format.js'
import {
  CONFIGURABLE_FIELD_TYPES,
  FIELD_TYPE,
  NATIVE_FIELD_TYPES,
} from '../enums/field-type.js'
import type { FIELD_VALIDATION } from '../enums/field.js'
import {
  type RELATIONSHIP_ON_DELETE,
  type RelationshipSide,
} from '../enums/relationship.js'
// The vocabulary of field types and formats lives in `@lowcodejs/shared`, the
// same as the frontend's and `RowSchemaBuilder`'s.
// Native = created by the platform, never chosen by the user. The split
// lives in `@lowcodejs/shared`, the same as the create field body's.
export const FIELD_TYPE_NATIVE_VALUES: Array<ValueOf<typeof FIELD_TYPE>> = [
  ...NATIVE_FIELD_TYPES,
]

/**
 * Every field type: use it in the RESPONSE enums (includes the native ones).
 * Derived from `FIELD_TYPE` so a new type never needs to be repeated
 * by hand in the Fastify JSON Schemas.
 */
export const FIELD_TYPE_ALL_VALUES = Object.values(FIELD_TYPE)

/**
 * User-configurable types: use them in the BODY enums (create/edit field).
 */
export const FIELD_TYPE_CONFIGURABLE_VALUES: Array<ValueOf<typeof FIELD_TYPE>> =
  [...CONFIGURABLE_FIELD_TYPES]

export type Category = {
  id: string
  label: string
  // `false` = a tree node that groups, but cannot be chosen.
  selectable?: boolean
  // A recursive tree: each child is another Category.
  children: Category[]
  /**
   * Who sees and who edits the items of the folder (Documents layout). An
   * absent action inherits from the parent folder; at the root, no limit
   * beyond the table. Changes only through the folder permissions route,
   * with UPDATE_TABLE.
   */
  permissions?: CategoryPermissions
}

export type CategoryPermissions = {
  VIEW_ROW?: PermissionBinding | null
  UPDATE_ROW?: PermissionBinding | null
}

export type Dropdown = {
  id: string
  label: string
  color?: string | null
  /** Slug of the field used to sort the cards of this list in Kanban. */
  sortField?: string | null
  /** Sort direction of the cards of this list in Kanban. */
  sortDirection?: 'asc' | 'desc' | null
}

export type RelationshipLabelPart = {
  /**
   * A dot-separated path, relative to the related table.
   * E.g. "nome", "categoria.nome", "fornecedor.cidade.uf".
   */
  path: string
  /** A friendly label for the path (for display in the configuration UI). */
  label?: string
}

export type FieldConfigurationRelationship = {
  table: Pick<Table, '_id' | 'slug'>
  field: Pick<Field, '_id' | 'slug'>
  order: 'asc' | 'desc'
  /**
   * When true, the options' label is composed of `labelParts` + `labelSeparator`.
   * When false/absent, keeps the legacy behavior (label = `field.slug`).
   */
  customLabel?: boolean
  /** The ordered list of paths that make up the custom label. */
  labelParts?: RelationshipLabelPart[]
  /** Separator used between the `labelParts`. Default: " - ". */
  labelSeparator?: string
  /**
   * Shows the inner management table of this side on the detail screen. A presentation
   * control independent of `multiple`. Default true.
   */
  visible?: boolean
  /** Back-pointer to the RelationshipDefinition that is the source of truth. */
  relationshipId?: string | null
  /**
   * Which side of the `RelationshipDefinition` this field represents. Persisted so
   * the detail screen knows which `side` to pass to the `/links` endpoints without
   * needing to load the definition. `source` = declaring field; `target` =
   * mirror field.
   */
  side?: RelationshipSide | null
  /**
   * How the relationship shows up in the form: `select` (direct link
   * multi-select, the historical default) or `manage` (inner tables / cards +
   * Sheet). Absence = `select`.
   */
  formMode?: 'select' | 'manage'
  /**
   * Behavior on delete (§9). Config of the source side on field creation/edit;
   * the effective source of truth is `RelationshipDefinition.onDelete`.
   */
  onDelete?: ValueOf<typeof RELATIONSHIP_ON_DELETE>
  /**
   * Config of the mirror (target) side collected on the source field screen.
   * `multiple` derives the cardinality; `visible`/`label` control the endpoint.
   */
  mirror?: {
    multiple: boolean
    visible: boolean
    label?: string
  }
  /** Numeric limit of links on this side. null = unlimited. */
  max?: number | null
}

export type FieldConfigurationGroup = {
  _id?: string
  slug: string
}

// Per-context field visibility: each context points to a binding
// (Group|Public|Nobody). Nobody = hidden.
export type FieldPermissions = {
  list: PermissionBinding
  form: PermissionBinding
  detail: PermissionBinding
}

// Custom label per field display context.
export type FieldLabel = {
  list: string | null
  filter: string | null
  form: string | null
  detail: string | null
}

/**
 * Parameters of ONE rule: the range's `min`/`max`, the "different from" `values`,
 * and so on. A scalar or a list of scalars -- no rule nests an object, and a
 * recursive type here blows the `Field` inference depth.
 */
export type FieldValidationConfigValue =
  string | number | boolean | null | Array<string | number>

export type FieldValidationConfig = {
  [key: string]: FieldValidationConfigValue
}

// A validation rule configured on a field. `config` carries the rule's
// parameters (e.g. IS_IN_RANGE uses { min, max }; IS_NOT uses { values }). Rules without
// parameters use `{}`.
export type FieldValidationSetting = {
  rule: ValueOf<typeof FIELD_VALIDATION>
  config: FieldValidationConfig
}

export type Field = Merge<
  Base,
  {
    name: string
    slug: string
    type: ValueOf<typeof FIELD_TYPE>
    required: boolean
    multiple: boolean
    format: ValueOf<typeof FIELD_FORMAT> | null
    // The field's value validation rules (the single validation layer).
    // Optional in the type; at runtime always present ([] by the model default
    // + migration 19).
    validations?: FieldValidationSetting[]
    // Shows the field in the filter bar (UX config, not a permission).
    showInFilter: boolean
    // FIELD_GROUP child fields: eligibility to show up in the parent table's general
    // listing. `showInParentList` (config in the form) injects the field into
    // "Gerenciar campos" of the main list; `visibleInParentList` (toggle in
    // Gerenciar) controls whether the column is actually rendered. It is not a permission:
    // the child field's `permissions.list` only governs the group's sub-table.
    showInParentList?: boolean
    visibleInParentList?: boolean
    // Per-context visibility (list/form/detail). null only in documents
    // not yet backfilled (migration 10).
    permissions?: FieldPermissions | null
    widthInForm: number | null
    widthInList: number | null
    widthInDetail: number | null
    // Limit of chips shown before summarizing the rest as "+N", applicable
    // to the DROPDOWN, RELATIONSHIP, USER and USER_GROUP fields when multiple.
    // null = no limit, shows every selected one.
    visibleChipsLimit?: number | null
    tip?: string | null
    htmlContent?: string | null
    defaultValue: string | string[] | null
    locked?: boolean
    native?: boolean
    /**
     * What the trash turns off, kept so the restore gives it back. Without this
     * restoring brought every field back to PUBLIC in the three contexts and with
     * filter -- the restricted field came out of the trash open.
     */
    trashedConfig?: FieldTrashedConfig | null
    // Custom label per display context. `name` remains the original
    // name (it controls the slug). Each key overrides the name only in its
    // specific context; null on any key = uses the name. null on the whole
    // object = no custom label in any context.
    label?: FieldLabel | null
    relationship: FieldConfigurationRelationship | null
    dropdown: Dropdown[]
    allowCustomDropdownOptions?: boolean
    allowCreateRelationshipRecords?: boolean
    // USER field: when true, writes the logged-in user into the record if no user
    // id is sent in the payload (create and update). See `RowWriteService`.
    fillWithCurrentUserWhenEmpty?: boolean
    // USER_GROUP field: when true, writes the logged-in user's direct groups
    // if no group id is sent in the payload.
    fillWithCurrentUserGroupsWhenEmpty?: boolean
    category: Category[]
    group: FieldConfigurationGroup | null
  }
>

export type FieldCreatePayload = Pick<
  Field,
  | 'name'
  | 'slug'
  | 'type'
  | 'required'
  | 'multiple'
  | 'format'
  | 'validations'
  | 'showInFilter'
  | 'showInParentList'
  | 'visibleInParentList'
  | 'permissions'
  | 'widthInForm'
  | 'widthInList'
  | 'widthInDetail'
  | 'visibleChipsLimit'
  | 'tip'
  | 'locked'
  | 'native'
  | 'label'
  | 'defaultValue'
  | 'relationship'
  | 'dropdown'
  | 'allowCustomDropdownOptions'
  | 'allowCreateRelationshipRecords'
  | 'category'
  | 'group'
>

// Default labels of the native fields (single source). The `name`s of the native lists
// reference this map; the frontend also mirrors it for the editor placeholder.
export const NATIVE_FIELD_LABEL_DEFAULTS = {
  _id: 'ID',
  creator: 'Criador',
  createdAt: 'Criado em',
  updatedAt: 'Modificado em',
  updater: 'Modificado por',
  status: 'Status',
  trashedAt: 'Enviado para lixeira em',
} as const satisfies Record<string, string>

/**
 * An order field the view itself creates and maintains (Kanban writes the
 * card position in `ordem-kanban`). It is the only target of the reorder shortcut: the
 * shortcut writes without validation, without a script and without a field guard, so `locked`
 * alone was not enough -- the native ones (`creator`, `status`, `_id`...) and the
 * locked forum fields are also `locked`.
 */
export const KANBAN_ORDER_FIELD_SLUG = 'ordem-kanban'

export const VIEW_ORDER_FIELD_SLUGS: ReadonlyArray<string> = [
  KANBAN_ORDER_FIELD_SLUG,
]

/** The `defaultValue` as the field body sends it: text, a list or nothing. */
export type FieldDefaultInput = string | string[] | null | undefined

/** The group as the field body sends it: only the slug, or the object. */
export type FieldGroupRefInput =
  string | { slug: string; _id?: string | null } | null | undefined

/** The group reference as the field keeps it. */
export type FieldGroupRef = { slug: string; _id?: string }

/**
 * The field body boundary (`typescript.md` §2.1): `defaultValue` and
 * `group` arrive in more than one shape, and it is here, and only here, that the shape is
 * read. The entity gets what comes out of here.
 */
export class FieldInput {
  /** The default as a list; `null` when empty. */
  static defaultList(value: FieldDefaultInput): string[] | null {
    if (Array.isArray(value)) {
      if (value.length > 0) return value
      return null
    }
    if (value) return [value]
    return null
  }

  /** The default as text (the first of the list); `null` when empty. */
  static defaultText(value: FieldDefaultInput): string | null {
    if (Array.isArray(value)) return value.at(0) ?? null
    if (value) return value
    return null
  }

  /**
   * "No default" does not have a single shape: `null`, `undefined`, `''` or `[]`
   * depending on the type and the path. All four are the same state.
   */
  static isEmptyDefault(value: FieldDefaultInput): boolean {
    if (Array.isArray(value)) return value.length === 0
    return !value
  }

  /** Two equal defaults, with the empty one normalized. */
  static isSameDefault(a: FieldDefaultInput, b: FieldDefaultInput): boolean {
    const emptyA = FieldInput.isEmptyDefault(a)
    const emptyB = FieldInput.isEmptyDefault(b)
    if (emptyA || emptyB) return emptyA === emptyB
    if (Array.isArray(a) && Array.isArray(b)) {
      if (a.length !== b.length) return false
      return a.every((item, index) => item === b[index])
    }
    return a === b
  }

  /** The body group as the field keeps it; `null` without a group. */
  static groupRef(group: FieldGroupRefInput): FieldGroupRef | null {
    if (typeof group === 'string') return { slug: group }
    if (!group) return null

    const ref: FieldGroupRef = { slug: group.slug }
    if (group._id) ref._id = group._id
    return ref
  }

  /** The body group's slug; `null` without a group. */
  static groupSlug(group: FieldGroupRefInput): string | null {
    return FieldInput.groupRef(group)?.slug ?? null
  }
}

/** The field payloads the platform builds: native, regular, copy. */
export class FieldPresets {
  /**
   * The per-context field permission map from boolean flags
   * (compat with the old list/form/detail = visible/hidden configuration).
   */
  static permissions(
    list: boolean,
    form: boolean,
    detail: boolean,
  ): FieldPermissions {
    return {
      list: FieldPresets.visibility(list),
      form: FieldPresets.visibility(form),
      detail: FieldPresets.visibility(detail),
    }
  }

  /**
   * The creation payload of a regular field, with the defaults each creator
   * wrote by hand: non-native, unlocked, visible in the three contexts,
   * widths 50/10/50, no relationship, option, category or group. What
   * differs in each caller (`widthInDetail`, `required`, `showInFilter`...)
   * goes in the override.
   */
  static create(
    partial: Merge<
      Partial<FieldCreatePayload>,
      Pick<FieldCreatePayload, 'name' | 'slug' | 'type'>
    >,
  ): FieldCreatePayload {
    const { name, slug, type, ...overrides } = partial
    return {
      name,
      slug,
      type,
      native: false,
      locked: false,
      required: false,
      multiple: false,
      format: null,
      showInFilter: true,
      permissions: FieldPresets.permissions(true, true, true),
      widthInForm: 50,
      widthInList: 10,
      widthInDetail: 50,
      defaultValue: null,
      relationship: null,
      dropdown: [],
      category: [],
      group: null,
      ...overrides,
    }
  }

  /** The "Nome" field of a table created without fields: text, required, visible. */
  static nameField(): FieldCreatePayload {
    return FieldPresets.create({
      name: 'Nome',
      slug: 'nome',
      type: FIELD_TYPE.TEXT_SHORT,
      required: true,
      format: FIELD_FORMAT.ALPHA_NUMERIC,
    })
  }

  /**
   * The copy of an existing field into another table (clone and import): the
   * configuration keys, without `_id` nor trash state. A field without
   * `permissions` (a document older than migration 10) is born visible in the three
   * contexts.
   */
  static copyOf(field: Field): FieldCreatePayload {
    return {
      name: field.name,
      slug: field.slug,
      type: field.type,
      required: field.required,
      multiple: field.multiple,
      format: field.format,
      validations: field.validations,
      permissions:
        field.permissions ?? FieldPresets.permissions(true, true, true),
      showInFilter: field.showInFilter,
      defaultValue: field.defaultValue,
      locked: field.locked,
      relationship: field.relationship,
      dropdown: field.dropdown,
      category: field.category,
      group: field.group,
      widthInForm: field.widthInForm,
      widthInList: field.widthInList,
      widthInDetail: field.widthInDetail,
    }
  }

  /**
   * A table's seven native fields, in a new list on each call: whoever
   * gets it passes it to `insertMany`, and two calls never share an object.
   */
  static nativeList(): FieldCreatePayload[] {
    return [
      FieldPresets.native('_id', FIELD_TYPE.IDENTIFIER, { visible: false }),
      FieldPresets.native('creator', FIELD_TYPE.CREATOR, { visible: true }),
      FieldPresets.native('createdAt', FIELD_TYPE.CREATED_AT, {
        visible: true,
        format: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS,
      }),
      FieldPresets.native('updatedAt', FIELD_TYPE.UPDATED_AT, {
        visible: true,
        format: FIELD_FORMAT.DD_MM_YYYY_HH_MM_SS,
      }),
      FieldPresets.native('updater', FIELD_TYPE.UPDATER, { visible: true }),
      FieldPresets.native('status', FIELD_TYPE.STATUS, { visible: false }),
      FieldPresets.native('trashedAt', FIELD_TYPE.TRASHED_AT, {
        visible: false,
      }),
    ]
  }

  /**
   * A native field: the 14 fixed keys are the same in all seven, only the slug,
   * type, format and visibility change. `showInFilter` follows the list
   * visibility and the `name` comes from `NATIVE_FIELD_LABEL_DEFAULTS`.
   */
  private static native(
    slug: keyof typeof NATIVE_FIELD_LABEL_DEFAULTS,
    type: ValueOf<typeof FIELD_TYPE>,
    options: {
      visible: boolean
      format?: ValueOf<typeof FIELD_FORMAT> | null
    },
  ): FieldCreatePayload {
    return {
      name: NATIVE_FIELD_LABEL_DEFAULTS[slug],
      slug,
      type,
      native: true,
      locked: true,
      required: false,
      multiple: false,
      format: options.format ?? null,
      showInFilter: options.visible,
      permissions: FieldPresets.permissions(
        options.visible,
        false,
        options.visible,
      ),
      widthInForm: null,
      widthInList: 10,
      widthInDetail: null,
      defaultValue: null,
      relationship: null,
      dropdown: [],
      category: [],
      group: null,
    }
  }

  /** A field's visibility binding: visible = PUBLIC, hidden = NOBODY. */
  private static visibility(visible: boolean): PermissionBinding {
    if (visible) return { kind: PERMISSION_TARGET.PUBLIC, group: null }
    return { kind: PERMISSION_TARGET.NOBODY, group: null }
  }
}

export const FIELD_NATIVE_LIST: FieldCreatePayload[] = FieldPresets.nativeList()

/**
 * The native fields of a FIELD_GROUP subtable.
 *
 * Today they are exactly the same as the root table's: it was a second literal copy
 * of the same 140 lines, and the two diverging by oversight would give no error
 * anywhere -- only a group born without `updater`, or with a label different
 * from the root's.
 *
 * The name still exists because it states the intent at the call site (FIELD_GROUP
 * field `create`, table clone and import) and because the two may diverge
 * the day a native field makes sense only at one level.
 *
 * A new list and not an alias: each consumer passes the list to
 * `FieldModel.insertMany`, and two literal lists gave independent objects.
 * Sharing the same reference would let a write at one level leak into the other.
 */
export const FIELD_GROUP_NATIVE_LIST: FieldCreatePayload[] =
  FieldPresets.nativeList()

export type FieldTrashedConfig = {
  permissions: FieldPermissions | null
  showInFilter: boolean
  required: boolean
}

/** A field patch: `_id` plus any subset of the creation payload. */
export type FieldPatch = Merge<
  Pick<Field, '_id'>,
  Merge<
    Partial<FieldCreatePayload>,
    {
      trashed?: boolean
      trashedAt?: Date | null
      trashedConfig?: FieldTrashedConfig | null
    }
  >
>
