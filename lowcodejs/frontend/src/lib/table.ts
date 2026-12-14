import type { CSSProperties } from 'react'
import type { DeepPartial } from 'react-hook-form'

import type { SearchableOption } from '#/lib/row-form-value'
import { textOf } from '#/lib/text-of'
import type { TreeNode } from '#/lib/tree-nodes'
import { m } from '#/paraglide/messages.js'
import { Cnpj, Cpf, Email, MaskedText, Phone } from '@lowcodejs/shared'
import type {
  Category,
  LayoutFields,
  Merge,
  RowFieldGroupItem,
  RowPayload,
  RowPayloadValue,
  WorkspaceFieldDropdownResponse,
  WorkspaceFieldShowResponse,
  WorkspaceFileShowResponse,
  WorkspaceRowShowResponse,
  WorkspaceTableShowResponse,
} from '@lowcodejs/shared'

import { decimalToInput, normalizeDecimal } from './br-number'
import { FIELD_FORMAT, FIELD_TYPE, FIELD_VALIDATION } from './entity'
import { resolveRelationshipLabel } from './relationship-label'
import {
  defaultIds,
  defaultText,
  formGroupItems,
  formIds,
  formLooseText,
  formOptions,
  formStorages,
  formString,
  formTextItems,
  hasPayloadValue,
  isEmptyFormValue,
  toPayloadText,
} from './row-form-value'
import {
  isRowDocument,
  isStorageDocument,
  isText,
  readItemId,
  readItems,
  readList,
  readOption,
  readText,
} from './row-read'
import {
  validationConfigList,
  validationConfigNumber,
} from './validation-config'

type FieldLabelContext = 'list' | 'filter' | 'form' | 'detail'

// Display label of the field per context. A custom `label` takes priority
// over `name` (which is still the original name that controls the slug). Never
// touches the slug. Default context: 'list'.
export function resolveFieldLabel(
  field: Pick<WorkspaceFieldShowResponse, 'name' | 'label'>,
  context: FieldLabelContext = 'list',
): string {
  const label = field.label?.[context]?.trim()
  if (label) return label
  return field.name
}

// N:N (many-to-many): both sides multiple. Only N:N uses the pivot/links.
export function isManyToManyRelationship(
  field: WorkspaceFieldShowResponse,
): boolean {
  if (field.type !== FIELD_TYPE.RELATIONSHIP) return false
  if (!field.multiple) return false
  return Boolean(field.relationship?.mirror?.multiple)
}

// Relationship managed by the repeater (/links endpoints): only when formMode is
// 'manage' AND the cardinality is N:N. In 1:1/1:N the backend rejects /links
// (N:N-only), so they fall into 'select' mode (FK written in the row payload).
export function isManagedRelationship(
  field: WorkspaceFieldShowResponse,
): boolean {
  if (field.relationship?.formMode !== 'manage') return false
  return isManyToManyRelationship(field)
}

export function getDropdownItem(
  items: Array<WorkspaceFieldDropdownResponse>,
  id: string,
): WorkspaceFieldDropdownResponse | undefined {
  return items.find((item) => item.id === id)
}

/**
 * Categories of a field without a tree. Stable across renders: `field.category ??
 * []` would create a new array on every render and invalidate the `useMemo` that reads it.
 */
export const NO_CATEGORIES: ReadonlyArray<Category> = []

/**
 * The field category tree in the shape `TreeEditor` draws. It lived
 * copied in the category field and in the filters panel.
 */
export function convertCategoriesToTreeNodes(
  categories: ReadonlyArray<Category>,
): Array<TreeNode> {
  return categories.map((cat) => {
    let children: Array<TreeNode> = []
    if (cat.children.length > 0) {
      children = convertCategoriesToTreeNodes(cat.children)
    }
    return {
      id: cat.id,
      label: cat.label,
      selectable: cat.selectable,
      children,
    }
  })
}

/**
 * The label of a category by id, walking the tree. Same: two copies.
 */
export function findCategoryLabel(
  categoryId: string,
  categories: ReadonlyArray<Category>,
): string | null {
  return getCategoryItem(categories, categoryId)?.label ?? null
}

export function getCategoryItem(
  categories: ReadonlyArray<Category>,
  id: string,
): Category | undefined {
  for (const category of categories) {
    if (category.id === id) {
      return category
    }
    if (category.children.length > 0) {
      const found = getCategoryItem(category.children, id)
      if (found) return found
    }
  }
  return undefined
}

/**
 * The labels of the path to the item, from root to leaf (`['A', 'B', 'C']`).
 * Empty list when the id is not in the tree.
 */
export function getCategoryPath(
  categories: Array<Category>,
  id: string,
): Array<string> {
  for (const category of categories) {
    if (category.id === id) return [category.label]
    const rest = getCategoryPath(category.children, id)
    if (rest.length > 0) return [category.label, ...rest]
  }
  return []
}

export type CategoryTreeNode = {
  id: string
  label: string
  children?: Array<CategoryTreeNode>
}

/**
 * The tree flattened in pre-order, each item with the whole path in the label
 * (`A / B / C`). It lived copied in the category default value and in the two
 * `forms` plugins, each with its own separator.
 */
export function flattenCategoryPaths(
  categories: Array<CategoryTreeNode>,
  separator = ' / ',
  prefix = '',
): Array<{ id: string; label: string }> {
  return categories.flatMap((category) => {
    let label = category.label
    if (prefix) label = `${prefix}${separator}${category.label}`
    return [
      { id: category.id, label },
      ...flattenCategoryPaths(category.children ?? [], separator, label),
    ]
  })
}

/**
 * The options of a selection field: the DROPDOWN ones, or the flattened CATEGORY
 * tree. Empty for any other type.
 */
export function getSelectionFieldOptions(
  field: WorkspaceFieldShowResponse | undefined,
): Array<{ id: string; label: string }> {
  if (!field) return []
  if (field.type === FIELD_TYPE.DROPDOWN) {
    return (field.dropdown ?? []).map((option) => ({
      id: option.id,
      label: option.label,
    }))
  }
  if (field.type === FIELD_TYPE.CATEGORY) {
    return flattenCategoryPaths(field.category ?? [])
  }
  return []
}

export type FileFieldValue = {
  storages: Array<WorkspaceFileShowResponse>
  files: Array<File>
}

/**
 * The value of **one** simple field in the record FORM. Not to be confused with
 * `RowResultValue` from `interfaces.ts`, which is the value READ from a row: the
 * form holds the draft (text, ids, combobox option, file not
 * uploaded yet), the response holds the populated entity.
 *
 * `null` is part of the union because that is how the low-code **clears** a field.
 */
export type RowFormFieldValue =
  string | null | Array<string> | FileFieldValue | Array<SearchableOption>

/**
 * The value of **any** field in the form: the simple ones above, plus
 * FIELD_GROUP, whose value is the list of subdocuments being edited.
 *
 * This union is the contract of the whole form. Before, the form was
 * `Record<string, unknown>` and each normalizer reopened the value in the dark.
 */
export type FieldValue = RowFormFieldValue | Array<RowFieldGroupItem>

export type CreateRowDefaultValue = Record<string, FieldValue>

function toDefaultSearchableOptions(
  field: Pick<WorkspaceFieldShowResponse, 'defaultValue'>,
): Array<{ value: string; label: string }> {
  return defaultIds(field).map((id) => ({ value: id, label: '' }))
}

/**
 * A field the user fills in: outside the trash, not native and not managed by the
 * system (reaction, evaluation, group, HTML content).
 */
export function isUserFormField(field: WorkspaceFieldShowResponse): boolean {
  if (field.trashed || field.native) return false
  return (
    field.type !== FIELD_TYPE.REACTION &&
    field.type !== FIELD_TYPE.EVALUATION &&
    field.type !== FIELD_TYPE.FIELD_GROUP &&
    field.type !== FIELD_TYPE.HTML_CONTENT
  )
}

/** The initial value of a field in the create form. */
function fieldDefaultValue(field: WorkspaceFieldShowResponse): FieldValue {
  switch (field.type) {
    case FIELD_TYPE.TEXT_SHORT:
    case FIELD_TYPE.TEXT_LONG:
      return field.defaultValue ?? ''
    case FIELD_TYPE.DATE:
      return defaultText(field) || ''
    case FIELD_TYPE.DROPDOWN:
    case FIELD_TYPE.CATEGORY:
    case FIELD_TYPE.USER_GROUP:
      return defaultIds(field)
    case FIELD_TYPE.FILE:
      return { storages: [], files: [] }
    case FIELD_TYPE.RELATIONSHIP:
    case FIELD_TYPE.USER:
      return toDefaultSearchableOptions(field)
    default:
      return ''
  }
}

export function buildCreateRowDefaultValues(
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
  overrides?: CreateRowDefaultValue,
): CreateRowDefaultValue {
  const defaults: CreateRowDefaultValue = {}

  for (const field of fields) {
    if (!isUserFormField(field)) continue

    defaults[field.slug] = fieldDefaultValue(field)
  }

  if (overrides) {
    for (const [key, value] of Object.entries(overrides)) {
      if (key in defaults) defaults[key] = value
    }
  }

  return defaults
}

export type UpdateRowDefaultValue = FieldValue

/** An item INSIDE a FORM field value. */
export type FieldValueItem = string | SearchableOption | RowFieldGroupItem

export function buildUpdateRowDefaultValues(
  data: WorkspaceRowShowResponse,
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
): Record<string, UpdateRowDefaultValue> {
  const defaults: Record<string, UpdateRowDefaultValue> = {}

  for (const field of fields) {
    if (!isUserFormField(field)) continue

    const value = data[field.slug]

    switch (field.type) {
      case FIELD_TYPE.TEXT_SHORT:
      case FIELD_TYPE.TEXT_LONG: {
        const text = readText(value)
        if (text) {
          // A stored decimal `1234.56` goes into the field as `1234,56`.
          defaults[field.slug] = text
          if (field.format === FIELD_FORMAT.DECIMAL)
            defaults[field.slug] = decimalToInput(text)
        } else {
          defaults[field.slug] = defaultText(field) ?? ''
        }
        break
      }
      case FIELD_TYPE.DATE: {
        defaults[field.slug] = readText(value) ?? ''
        break
      }
      case FIELD_TYPE.FILE: {
        defaults[field.slug] = {
          files: [],
          storages: readItems(value).filter(isStorageDocument),
        }
        break
      }
      case FIELD_TYPE.RELATIONSHIP: {
        const relConfig = field.relationship

        defaults[field.slug] = readItems(value)
          .filter(isRowDocument)
          .map((row) => ({
            value: row._id,
            label: resolveRelationshipLabel(row, relConfig),
          }))
        break
      }
      // The stored options come as a list; DROPDOWN under the DATE branch kept only
      // a string and loaded the field empty, so saving wiped it.
      case FIELD_TYPE.DROPDOWN:
      case FIELD_TYPE.CATEGORY: {
        defaults[field.slug] = readItems(value).filter(isText)
        break
      }
      case FIELD_TYPE.USER: {
        defaults[field.slug] = readItems(value).map(readOption)
        break
      }
      case FIELD_TYPE.USER_GROUP: {
        defaults[field.slug] = readItems(value).map(readItemId)
        break
      }
      default: {
        defaults[field.slug] = readText(value) ?? ''
      }
    }
  }

  return defaults
}

/**
 * Builds a row payload from the form values. The narrowing of
 * `FieldValue` to the shape the API expects happens here, per field type.
 */
export function buildRowPayload(
  values: Partial<RowValues>,
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
): RowPayload {
  const payload: RowPayload = {}

  for (const field of fields) {
    if (!isUserFormField(field)) continue
    const value = values[field.slug]
    payload[field.slug] = mountRowValue(value, field)
  }

  return payload
}

/** The first item in a single field; all of them in a multiple one. */
function pickByMultiple<T>(items: Array<T>, isMultiple: boolean): Array<T> {
  if (isMultiple) return items
  return items.slice(0, 1)
}

// `undefined` arrives when the form does not have the field key; each type already
// treats it as empty (`toItems`/`toStorages` return an empty list).
export function mountRowValue(
  value: FieldValue | undefined,
  field: WorkspaceFieldShowResponse,
): RowPayloadValue {
  const isMultiple = field.multiple

  switch (field.type) {
    case FIELD_TYPE.EVALUATION:
    case FIELD_TYPE.REACTION:
      // Managed by the system: never goes into the payload.
      return null
    case FIELD_TYPE.TEXT_SHORT:
    case FIELD_TYPE.TEXT_LONG:
      // Empty is empty: the default value already went into the create form
      // (`buildCreateRowDefaultValues`). Swapping '' for the default here made
      // clearing the field on edit write the default again.
      if (value !== '' && value !== null && value !== undefined) {
        // "1.234,56" becomes "1234.56", which is what the API stores and sorts.
        if (field.format === FIELD_FORMAT.DECIMAL)
          return normalizeDecimal(textOf(value))
        // CPF, CNPJ and phone go with digits only: `.parse()` removes the mask
        // the input shows (_doc-lib/use-mask-input.md#shadcn).
        return MaskedText.stored(field.format, textOf(value))
      }

      return null
    case FIELD_TYPE.DROPDOWN:
    case FIELD_TYPE.CATEGORY:
    case FIELD_TYPE.USER_GROUP:
      // `null` (cleared field) and `undefined` become an empty list.
      return pickByMultiple(formTextItems(value), isMultiple)
    case FIELD_TYPE.DATE:
      return formString(value) || null
    case FIELD_TYPE.FILE:
      return pickByMultiple(formStorages(value), isMultiple).map((s) => s._id)
    case FIELD_TYPE.RELATIONSHIP:
    case FIELD_TYPE.USER:
      return pickByMultiple(formOptions(value), isMultiple).map(
        (option) => option.value,
      )
    default:
      return formLooseText(value)
  }
}

/**
 * The values of a record form. The keys are the field slugs,
 * defined at runtime by the table configuration; the value is `FieldValue`, the
 * closed union of what a field can hold in the form. Narrowing by field
 * type happens in `mountRowValue` / `buildPayload`.
 */
export type RowValues = Record<string, FieldValue>

/**
 * What `useWatch({ control })` and `form.getValues()` return: React Hook Form
 * types them as `DeepPartial`, because a field not touched yet may have no
 * key, neither at the first level nor inside a FILE value or a group
 * item. Whoever reads the form **in progress** gets this, not `RowValues`.
 */
export type RowWatchedValues = DeepPartial<RowValues>

/**
 * Defaults of the record create form, including the fields that
 * `buildCreateRowDefaultValues` skips (native, group, HTML content). Used
 * by the create form and by the new kanban card.
 */
export function buildDefaultValues(
  fields: Array<WorkspaceFieldShowResponse>,
): RowValues {
  const defaults: RowValues = {}

  for (const field of fields) {
    if (field.trashed) continue

    defaults[field.slug] = fieldDefaultValue(field)
  }

  return defaults
}

/**
 * Payload of the record create form. It differs from `buildRowPayload`
 * by not skipping any field and by normalizing the FILE subfields of a
 * FIELD_GROUP.
 */
export function buildPayload(
  values: RowValues,
  fields: Array<WorkspaceFieldShowResponse>,
): RowPayload {
  const payload: RowPayload = {}

  for (const field of fields) {
    if (field.trashed) continue

    const value = values[field.slug]

    switch (field.type) {
      case FIELD_TYPE.DROPDOWN:
      case FIELD_TYPE.CATEGORY:
      case FIELD_TYPE.USER_GROUP: {
        // Always an array; a single field only takes the first.
        payload[field.slug] = pickByMultiple(formIds(value), field.multiple)
        break
      }
      case FIELD_TYPE.FILE:
        payload[field.slug] = pickByMultiple(
          formStorages(value),
          field.multiple,
        ).map((s) => s._id)
        break
      case FIELD_TYPE.RELATIONSHIP:
      case FIELD_TYPE.USER:
        payload[field.slug] = pickByMultiple(
          formOptions(value),
          field.multiple,
        ).map((option) => option.value)
        break
      case FIELD_TYPE.FIELD_GROUP:
        payload[field.slug] = formGroupItems(value)
        break
      default:
        payload[field.slug] = toPayloadText(value)
    }
  }

  return payload
}

// Check digit of the configurable rule, beyond the mask. The field format
// checks its own through `RowSchemaBuilder` (`lib/row-form-schema.ts`).
const DOCUMENT_CHECK: Record<
  string,
  { check: (value: string) => boolean; message: () => string }
> = {
  [FIELD_VALIDATION.IS_CPF]: {
    check: Cpf.isValid,
    message: m.rows_validation_cpf_check_digit,
  },
  [FIELD_VALIDATION.IS_CNPJ]: {
    check: Cnpj.isValid,
    message: m.rows_validation_cnpj_check_digit,
  },
}

// Email, phone, CPF and CNPJ are the value objects of `@lowcodejs/shared`,
// the same as the backend.
const URL_REGEX = /^https?:\/\/.+/

// Regexes of the pure validation rules (mirror `backend/app/core/field-rules.ts`).
const PURE_RULE_REGEX: Record<
  string,
  { regex: RegExp; message: () => string }
> = {
  [FIELD_VALIDATION.IS_EMAIL]: {
    regex: Email.PATTERN,
    message: m.rows_validation_rule_email,
  },
  [FIELD_VALIDATION.IS_URL]: {
    regex: URL_REGEX,
    message: m.rows_validation_rule_url,
  },
  [FIELD_VALIDATION.IS_NUMERIC]: {
    regex: /^-?\d+(\.\d+)?$/,
    message: m.rows_validation_number,
  },
  [FIELD_VALIDATION.IS_ALPHA_NUMERIC]: {
    regex: /^[a-zA-Z0-9]+$/,
    message: m.rows_validation_rule_alpha_numeric,
  },
  [FIELD_VALIDATION.IS_PHONE]: {
    regex: Phone.STORED,
    message: m.rows_validation_rule_phone,
  },
  [FIELD_VALIDATION.IS_CPF]: {
    regex: Cpf.STORED,
    message: m.rows_validation_rule_cpf,
  },
  [FIELD_VALIDATION.IS_CNPJ]: {
    regex: Cnpj.STORED,
    message: m.rows_validation_rule_cnpj,
  },
}

function isValidIban(raw: string): boolean {
  const iban = raw.replace(/\s+/g, '').toUpperCase()
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false
  if (iban.length < 15 || iban.length > 34) return false
  const rearranged = iban.slice(4) + iban.slice(0, 4)
  let expanded = ''
  for (const char of rearranged) {
    if (char >= '0' && char <= '9') {
      expanded += char
      continue
    }
    expanded += String(char.charCodeAt(0) - 55)
  }
  let remainder = 0
  for (const digit of expanded) {
    remainder = (remainder * 10 + Number(digit)) % 97
  }
  return remainder === 1
}

// Runs the PURE validation rules configured on the field (single layer). The
// database rules (is-unique, email-exists, etc.) are left to the backend on
// submit; here they are ignored. Returns the 1st error message or undefined.
function validatePureRules(
  field: WorkspaceFieldShowResponse,
  value: FieldValue,
): string | undefined {
  const validations = field.validations
  if (!validations || validations.length === 0) return undefined

  const empty = value === null || value === undefined || value === ''
  // The pure rules only apply to text (`types` of each rule in `labels.ts`).
  const text = formString(value)

  for (const { rule, config } of validations) {
    if (rule === FIELD_VALIDATION.NOT_EMPTY) {
      const blankString = text !== null && text.trim() === ''
      if (empty || blankString)
        return m.rows_validation_not_empty({
          field: resolveFieldLabel(field, 'form'),
        })
      continue
    }

    if (empty) continue
    if (text === null) continue

    const regexRule = PURE_RULE_REGEX[rule]
    if (regexRule) {
      // The rule checks what gets stored: the mask is removed first, as on the server.
      const stored = MaskedText.stored(rule, text)
      if (!regexRule.regex.test(stored)) return regexRule.message()
      const checkDigit = DOCUMENT_CHECK[rule]
      if (checkDigit && !checkDigit.check(stored)) return checkDigit.message()
      continue
    }

    if (rule === FIELD_VALIDATION.IS_IN_RANGE) {
      const num = validationConfigNumber(text)
      if (num === null) return m.rows_validation_number()
      const min = validationConfigNumber(config.min)
      const max = validationConfigNumber(config.max)
      if (min !== null && num < min) return m.rows_validation_min({ min })
      if (max !== null && num > max) return m.rows_validation_max({ max })
      continue
    }

    if (rule === FIELD_VALIDATION.IS_NOT) {
      const list = validationConfigList(config.values)
      if (list.map((item) => String(item)).includes(text))
        return m.rows_validation_not_allowed()
      continue
    }

    if (rule === FIELD_VALIDATION.IS_IBAN) {
      if (!isValidIban(text)) return m.rows_validation_iban()
      continue
    }
  }

  return undefined
}

/**
 * The required flag and the configurable rules of a dynamic field. The format
 * and the text ceiling come from the shared schema (`RowFormSchema.formSchema`,
 * which runs this first).
 */
export function buildFieldValidator(
  field: WorkspaceFieldShowResponse,
  value: FieldValue,
): string | undefined {
  const isRequired = field.required
  const isMultiple = field.multiple
  const invalidValue = isEmptyFormValue(value)

  if (isRequired) {
    if (!isMultiple && invalidValue) {
      return m.rows_validation_required({
        field: resolveFieldLabel(field, 'form'),
      })
    }

    if (isMultiple && invalidValue) {
      return m.rows_validation_required_multiple({
        field: resolveFieldLabel(field, 'form'),
      })
    }
  }

  const ruleError = validatePureRules(field, value)
  if (ruleError) return ruleError

  return undefined
}

// Responsive props of a form field wrapper: full width on mobile,
// configured % width (widthInForm) only from sm up. The width becomes a CSS var
// because the inline `style` would beat `w-full` on mobile. The Merge type allows the
// custom property without `as`. Reused by every field editor (row,
// inline relationship, inline/dialog group).
export function getFieldContainerProps(widthInForm?: number | null): {
  className: string
  style: Merge<CSSProperties, { '--field-w': string }>
} {
  return {
    className: 'w-full min-w-0 sm:w-(--field-w) sm:min-w-50',
    style: { '--field-w': `calc(${widthInForm ?? 50}% - 1rem)` },
  }
}

/**
 * The field that labels a table record: the **configured title field**,
 * otherwise the slug one, otherwise the first short text, otherwise any non-native.
 * It was copied in both field forms.
 *
 * Twin of `pickTitleField` (`backend/app/core/entity/table.entity.ts`),
 * and the order is the same on both sides.
 */
export function pickLabelField(table: WorkspaceTableShowResponse): {
  id: string
  slug: string
} {
  const fields = table.fields ?? []
  const titleField = resolveLayoutField(fields, table.layoutFields, 'title')
  if (titleField) return { id: titleField._id, slug: titleField.slug }
  if (table.rowSlugFieldId) {
    const slugField = fields.find((f) => f._id === table.rowSlugFieldId)
    if (slugField) return { id: slugField._id, slug: slugField.slug }
  }
  const textField = fields.find(
    (f: WorkspaceFieldShowResponse) =>
      !f.native && !f.trashed && f.type === FIELD_TYPE.TEXT_SHORT,
  )
  if (textField) return { id: textField._id, slug: textField.slug }
  const anyField = fields.find(
    (f: WorkspaceFieldShowResponse) => !f.native && !f.trashed,
  )
  if (anyField) return { id: anyField._id, slug: anyField.slug }
  return { id: '', slug: 'nome' }
}

/**
 * The text that labels a record: the value of the table title field
 * (`pickLabelField`), or `null` when it is empty or not text.
 *
 * It is what the share `<title>` and the record header show.
 */
export function rowTitle(
  table: WorkspaceTableShowResponse,
  row: WorkspaceRowShowResponse,
): string | null {
  const value = readText(row[pickLabelField(table).slug])
  if (value === null) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  return trimmed
}

/**
 * How the confirmation names the record: the title in quotes, or "o registro"
 * when it has no title (`rowTitle`) or the table has not arrived.
 */
export function rowConfirmName(
  table: WorkspaceTableShowResponse | undefined,
  row: WorkspaceRowShowResponse,
): string {
  let title: string | null = null
  if (table) title = rowTitle(table, row)
  if (!title) return m.rows_confirm_name_fallback()
  return `"${title}"`
}

/**
 * Whether the table has a field the person fills in (not native). Without any there is no
 * record to create: the "+ Registro" of the bar, the gallery and the empty state disappear.
 */
export function hasFillableFields(
  table: WorkspaceTableShowResponse | undefined,
): boolean {
  return (table?.fields ?? []).some((field) => !field.native)
}

/**
 * Does every required field of the group have a value? Mirrors the
 * `RowPayloadValidator` guard on the server: `null`, `undefined`, empty text and an empty
 * list count as absence.
 *
 * It lived copied in the group repeater and the relationship one, and the two
 * copies had different signatures (`RowFieldGroupItem` in one, `RowPayload`
 * in the other) for the same body. It accepts both: the guard only reads the key.
 */
export function allRequiredFilled(
  payload: RowFieldGroupItem | RowPayload,
  fields: ReadonlyArray<WorkspaceFieldShowResponse>,
): boolean {
  return fields.every(
    (field) => !field.required || hasPayloadValue(payload[field.slug]),
  )
}

/**
 * Does the record have a file in the cover field? Without this the field cell
 * drew "-" instead of the image; the caller shows "no image".
 */
export function hasLayoutCover(
  row: WorkspaceRowShowResponse,
  field: WorkspaceFieldShowResponse,
): boolean {
  return readList(row[field.slug]).length > 0
}

/**
 * The field of a layout role (title, cover...) by the configured id; without it,
 * the first active field of the expected type.
 */
export function resolveLayoutField(
  fields: Array<WorkspaceFieldShowResponse>,
  layoutFields: LayoutFields | null | undefined,
  role: keyof LayoutFields,
  fallbackType?: string,
): WorkspaceFieldShowResponse | undefined {
  const configuredId = layoutFields?.[role]

  if (configuredId) {
    const found = fields.find((f) => f._id === configuredId && !f.trashed)
    if (found) return found
  }

  if (fallbackType) {
    return fields.find((f) => f.type === fallbackType && !f.trashed)
  }

  return undefined
}
