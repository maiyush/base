import { CHIPS_LIMIT_FIELD_TYPES } from '#/lib/constant'
import { FIELD_TYPE } from '#/lib/entity'
import type { FIELD_FORMAT } from '#/lib/entity'
import { normalizeDefaultValue } from '#/lib/row-form-value'
import type {
  RelationshipLabelPart,
  ValueOf,
  WorkspaceFieldDropdownResponse,
  WorkspaceFieldShowResponse,
} from '@lowcodejs/shared'

import type { FieldCreateFormValues } from './field-fields-create'

function normalizeTip(tip: string): string | null {
  const normalized = tip.trim()
  if (normalized.length > 0) return normalized
  return null
}

/**
 * What create and edit field send the same, from the form. What differs
 * between the two (`type`, `slug`, `required`, `category`, trash) stays with the
 * caller. The edit form is the create one plus `trashed`, so it serves both.
 */
export function buildFieldPayloadBase(
  value: FieldCreateFormValues,
): Partial<WorkspaceFieldShowResponse> {
  // `Boolean` and not `!== ''`: the schema returns the key missing when the field
  // is not RELATIONSHIP, and comparing with an empty string would say "has a
  // relationship" for a text field.
  const hasRelationship = Boolean(value.relationship.tableId)
  const hasDropdown = (value.dropdown?.length ?? 0) > 0

  let htmlContent: string | undefined
  if (value.type === FIELD_TYPE.HTML_CONTENT) {
    htmlContent = value.htmlContent || undefined
  }

  // Label per context: empty becomes null (back to the name in that context).
  const labelList = value.label.list?.trim() || null
  const labelFilter = value.label.filter?.trim() || null
  const labelForm = value.label.form?.trim() || null
  const labelDetail = value.label.detail?.trim() || null

  let label: WorkspaceFieldShowResponse['label'] = null
  if (labelList || labelFilter || labelForm || labelDetail) {
    label = {
      list: labelList,
      filter: labelFilter,
      form: labelForm,
      detail: labelDetail,
    }
  }

  let format: ValueOf<typeof FIELD_FORMAT> | null = null
  if (value.format) format = value.format

  let dropdown: Array<WorkspaceFieldDropdownResponse> = []
  if (hasDropdown) dropdown = value.dropdown ?? []

  let allowCustomDropdownOptions = false
  if (value.type === FIELD_TYPE.DROPDOWN) {
    allowCustomDropdownOptions = value.allowCustomDropdownOptions
  }

  let allowCreateRelationshipRecords = false
  if (value.type === FIELD_TYPE.RELATIONSHIP) {
    allowCreateRelationshipRecords = value.allowCreateRelationshipRecords
  }

  let fillWithCurrentUserWhenEmpty = false
  if (value.type === FIELD_TYPE.USER) {
    fillWithCurrentUserWhenEmpty = value.fillWithCurrentUserWhenEmpty
  }

  let fillWithCurrentUserGroupsWhenEmpty = false
  if (value.type === FIELD_TYPE.USER_GROUP) {
    fillWithCurrentUserGroupsWhenEmpty =
      value.fillWithCurrentUserGroupsWhenEmpty
  }

  // Only the fields that render chips keep the "+N" summary limit.
  let visibleChipsLimit: number | null = null
  if (CHIPS_LIMIT_FIELD_TYPES.includes(value.type)) {
    visibleChipsLimit = value.visibleChipsLimit
  }

  let relationship: WorkspaceFieldShowResponse['relationship'] = null
  if (hasRelationship) {
    let labelParts: Array<RelationshipLabelPart> = []
    if (value.relationship.customLabel) {
      labelParts = value.relationship.labelParts ?? []
    }
    relationship = {
      table: {
        _id: value.relationship.tableId ?? '',
        slug: value.relationship.tableSlug ?? '',
      },
      field: {
        _id: value.relationship.fieldId ?? '',
        slug: value.relationship.fieldSlug ?? '',
      },
      order: value.relationship.order || 'asc',
      customLabel: value.relationship.customLabel,
      labelParts,
      labelSeparator: value.relationship.labelSeparator || ' - ',
      visible: value.relationship.sourceVisible,
      onDelete: value.relationship.onDelete,
      mirror: {
        multiple: value.relationship.mirrorMultiple,
        visible: value.relationship.mirrorVisible,
        label: value.relationship.mirrorLabel || undefined,
      },
      formMode: value.relationship.formMode,
      max: value.relationship.max ?? null,
    }
  }

  return {
    name: value.name,
    tip: normalizeTip(value.tip ?? ''),
    label,
    multiple: value.multiple,
    showInFilter: value.showInFilter,
    showInParentList: value.showInParentList,
    permissions: value.permissions,
    widthInForm: value.widthInForm,
    widthInList: value.widthInList,
    visibleChipsLimit,
    format,
    validations: value.validations ?? undefined,
    defaultValue: normalizeDefaultValue(value.type, value.defaultValue ?? ''),
    dropdown,
    allowCustomDropdownOptions,
    allowCreateRelationshipRecords,
    fillWithCurrentUserWhenEmpty,
    fillWithCurrentUserGroupsWhenEmpty,
    relationship,
    htmlContent,
  }
}
