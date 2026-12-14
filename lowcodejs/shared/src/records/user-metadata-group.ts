/**
 * Metadata groups: fields that extend the user of the installation, and the
 * values the account stores for them.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { Base, ValueOf } from './common.js'
import type { Merge } from '../merge.js'
import type { Category, Dropdown, FieldValidationSetting } from './field.js'
import type { FIELD_FORMAT } from '../enums/field-format.js'
import type { FIELD_TYPE } from '../enums/field-type.js'

/** Who may touch a metadata field besides the master. */
export type UserMetadataFieldPermissions = {
  /** The user edits this field on their own profile. */
  selfEdit: boolean
  /** The field shows as a column of the user list. */
  visibleInList: boolean
}

/**
 * A field of a metadata group, in the shape the dynamic form renders. It lives
 * inside the group (the `fields` collection is scoped by workspace and the
 * user is not), so it is a subdocument with no `_id` of its own: the slug is
 * the key of its value in `users.metadata.<group>.<field>`.
 */
export type UserMetadataField = {
  slug: string
  name: string
  type: ValueOf<typeof FIELD_TYPE>
  required: boolean
  multiple: boolean
  format: ValueOf<typeof FIELD_FORMAT> | null
  validations: FieldValidationSetting[]
  dropdown: Dropdown[]
  category: Category[]
  widthInForm: number
  permissions: UserMetadataFieldPermissions
}

/** A group of fields that extends the user of the installation. */
export type UserMetadataGroup = Merge<
  Base,
  {
    slug: string
    name: string
    description: string | null
    order: number
    active: boolean
    fields: UserMetadataField[]
  }
>

/** What `users.metadata` holds: field values by group slug, then field slug. */
export type UserMetadataValues = Record<string, Record<string, unknown>>
