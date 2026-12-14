import {
  FIELD_TYPE,
  CASCADE_FILTER_OPERATORS as FILTER_OPERATORS,
} from '@lowcodejs/shared'
import type { Field, Row, Merge, ValueOf } from '@lowcodejs/shared'
/**
 * What the cascade can do with each field type, in a single table.
 *
 *  - `multiValue`       matches with `$in`/`$nin` instead of scalar equality
 *  - `text`             accepts a `contains` (regex) search
 *  - `filterable`       may become a filter in the configuration
 *  - `selectableParent` may be the cascade's parent/child pair
 *
 * TOTAL map over `FIELD_TYPE`. They were four `Set<string>` spread across
 * two files: a new type silently went in as "none of these", and the column
 * it should turn on only showed up as a bug in production.
 */
export const CASCADE_FIELD_TYPE = {
  [FIELD_TYPE.TEXT_SHORT]: {
    multiValue: false,
    text: true,
    filterable: true,
    selectableParent: false,
  },
  [FIELD_TYPE.TEXT_LONG]: {
    multiValue: false,
    text: true,
    filterable: true,
    selectableParent: false,
  },
  [FIELD_TYPE.DROPDOWN]: {
    multiValue: true,
    text: false,
    filterable: true,
    selectableParent: false,
  },
  [FIELD_TYPE.CATEGORY]: {
    multiValue: true,
    text: false,
    filterable: true,
    selectableParent: false,
  },
  [FIELD_TYPE.RELATIONSHIP]: {
    multiValue: true,
    text: false,
    filterable: true,
    selectableParent: true,
  },
  [FIELD_TYPE.USER]: {
    multiValue: true,
    text: false,
    filterable: true,
    selectableParent: false,
  },
  [FIELD_TYPE.DATE]: {
    multiValue: false,
    text: false,
    filterable: true,
    selectableParent: false,
  },

  [FIELD_TYPE.USER_GROUP]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.FILE]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.FIELD_GROUP]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.REACTION]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.EVALUATION]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.HTML_CONTENT]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },

  // NATIVE: the consumers filter `field.native` before querying.
  [FIELD_TYPE.CREATOR]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.IDENTIFIER]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.CREATED_AT]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.UPDATED_AT]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.UPDATER]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.TRASHED_AT]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
  [FIELD_TYPE.STATUS]: {
    multiValue: false,
    text: false,
    filterable: false,
    selectableParent: false,
  },
} as const satisfies Record<
  ValueOf<typeof FIELD_TYPE>,
  {
    multiValue: boolean
    text: boolean
    filterable: boolean
    selectableParent: boolean
  }
>

/**
 * Ceiling of values an options list carries (and of the `$in` that resolves the
 * labels). The source table's `distinct` has no limit of its own.
 */
export const CASCADE_MAX_OPTION_VALUES = 500

/**
 * The type is written as a union of literals, and not derived from the list: the
 * OpenAPI generator reads the type through the AST and does not resolve `typeof CONST` (the
 * response enum would vanish). The list is the validator's (`@lowcodejs/shared`), the source of
 * the model too, and `satisfies` prevents it from leaving the type.
 */
export type CascadeDropdownFilterOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'is_empty'
  | 'is_not_empty'
  | 'date_between'

export const CASCADE_FILTER_OPERATORS =
  FILTER_OPERATORS satisfies readonly CascadeDropdownFilterOperator[]

export type CascadeDropdownFilter = {
  id: string
  fieldId: string
  fieldSlug: string
  fieldType: string
  operator: CascadeDropdownFilterOperator
  value: string | null
  values: string[]
  dateStart: string | null
  dateEnd: string | null
}

export type CascadeDropdownConfig = {
  _id?: string
  targetTableSlug: string
  targetFieldId: string
  targetFieldSlug: string
  sourceTableId: string
  sourceTableSlug: string
  parentFieldId: string
  parentFieldSlug: string
  childFieldId: string
  childFieldSlug: string
  enabled: boolean
  parentWidth: number
  childWidth: number
  filters: CascadeDropdownFilter[]
  createdAt?: Date
  updatedAt?: Date
}

export type CascadeDropdownOption = {
  value: string
  label: string
}

export type CascadeDropdownChildOption = Merge<
  CascadeDropdownOption,
  { row: Row }
>

export type CascadeDropdownFieldLookup = Pick<
  Field,
  '_id' | 'slug' | 'name' | 'type' | 'dropdown' | 'category'
>
