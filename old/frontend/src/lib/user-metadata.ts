import { toNestErrors } from '@hookform/resolvers'
import type { FieldErrors, FieldValues, Resolver } from 'react-hook-form'

import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import type {
  AdministratorUserMetadataFieldShowResponse,
  AdministratorUserMetadataGroupShowResponse,
  AdministratorUserMetadataValueResponse,
  AdministratorUserMetadataValuesResponse,
  WorkspaceFieldShowResponse,
  z,
} from '@lowcodejs/shared'

import { formatFieldDate } from './date-only'
import { FIELD_TYPE } from './entity'
import { RowFormSchema } from './row-form-schema'
import { buildDefaultValues, buildPayload, findCategoryLabel } from './table'
import type { RowValues } from './table'

/**
 * The metadata fields on the user screen (decision #44). The definition comes
 * from the server (`GET /user-metadata-groups`); the value lives in
 * `users.metadata.<group>.<field>`, and the form keeps the same path in
 * `metadata.<group>.<field>`.
 *
 * The field components are the registration form ones
 * (`components/common/dynamic-field/`), which read a `Field`: the metadata field
 * becomes a `Field` here, and the rest (initial value, validation, payload)
 * reuses the `table.ts` functions.
 */

/**
 * The account `metadata` as the form holds it: the shape of each group belongs
 * to the dynamic fields (`RowFormSchema`, through `withMetadataValidation`), so
 * only the ceiling is checked here, the same as the API's (`userMetadataValues`).
 */
export function userMetadataForm(): z.ZodOptional<
  z.ZodType<Record<string, RowValues>, Record<string, RowValues>>
> {
  return FormSchema.editorShape<Record<string, RowValues>>()
    .refine((value) => Object.keys(value).length <= 100, {
      params: { rule: 'maxLength', max: 100 },
    })
    .optional()
}

/** The groups the screen shows: a group turned off neither asks nor shows anything. */
export function liveMetadataGroups(
  groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>,
): Array<AdministratorUserMetadataGroupShowResponse> {
  return groups.filter((group) => group.active && group.fields.length > 0)
}

/** A metadata field the user list shows as a column, with the group it lives in. */
export type MetadataListColumn = {
  group: AdministratorUserMetadataGroupShowResponse
  field: AdministratorUserMetadataFieldShowResponse
}

/** The fields marked `visibleInList` of the live groups, in the definition order. */
export function metadataListColumns(
  groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>,
): Array<MetadataListColumn> {
  return liveMetadataGroups(groups).flatMap((group) =>
    group.fields
      .filter((field) => field.permissions.visibleInList)
      .map((field) => ({ group, field })),
  )
}

/** The path of the field in the form. */
export function metadataFieldPath(
  group: Pick<AdministratorUserMetadataGroupShowResponse, 'slug'>,
  field: Pick<AdministratorUserMetadataFieldShowResponse, 'slug'>,
): `metadata.${string}.${string}` {
  return `metadata.${group.slug}.${field.slug}`
}

/**
 * The group fields the screen lets edit: all of them for the MASTER, and only
 * the ones marked `selfEdit` when it is the owner on their own profile.
 */
export function editableMetadataFields(
  group: AdministratorUserMetadataGroupShowResponse,
  selfEditOnly: boolean,
): Array<AdministratorUserMetadataFieldShowResponse> {
  return group.fields.filter((field) => {
    if (selfEditOnly) return field.permissions.selfEdit
    return true
  })
}

/** The metadata field as the registration field renderer reads it. */
export function metadataFieldToField(
  field: AdministratorUserMetadataFieldShowResponse,
): WorkspaceFieldShowResponse {
  return {
    _id: field.slug,
    createdAt: new Date(0).toISOString(),
    updatedAt: null,
    trashedAt: null,
    trashed: false,
    name: field.name,
    slug: field.slug,
    type: field.type,
    required: field.required,
    multiple: field.multiple,
    format: field.format,
    validations: field.validations,
    showInFilter: false,
    widthInForm: field.widthInForm,
    widthInList: null,
    widthInDetail: null,
    defaultValue: null,
    relationship: null,
    dropdown: field.dropdown,
    category: field.category,
    group: null,
  }
}

function rowFields(
  group: AdministratorUserMetadataGroupShowResponse,
  selfEditOnly: boolean,
): Array<WorkspaceFieldShowResponse> {
  return editableMetadataFields(group, selfEditOnly).map(metadataFieldToField)
}

/** The stored value as the form keeps it: a list of ids or text. */
function storedToForm(
  field: AdministratorUserMetadataFieldShowResponse,
  stored: AdministratorUserMetadataValueResponse | undefined,
): string | Array<string> {
  if (
    field.type === FIELD_TYPE.DROPDOWN ||
    field.type === FIELD_TYPE.CATEGORY
  ) {
    if (Array.isArray(stored)) return stored
    if (stored) return [stored]
    return []
  }
  if (typeof stored === 'string') return stored
  return ''
}

/**
 * The initial form values: one per field of the live groups, with what the
 * account already has stored.
 */
export function metadataDefaults(
  groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>,
  stored: AdministratorUserMetadataValuesResponse | undefined,
): Record<string, RowValues> {
  const defaults: Record<string, RowValues> = {}

  for (const group of liveMetadataGroups(groups)) {
    const values = buildDefaultValues(group.fields.map(metadataFieldToField))
    for (const field of group.fields) {
      values[field.slug] = storedToForm(
        field,
        stored?.[group.slug]?.[field.slug],
      )
    }
    defaults[group.slug] = values
  }

  return defaults
}

/**
 * The values that go in the request: only the fields the screen lets edit.
 * Empty goes as `null` (clears the field), a list goes as a list.
 */
export function metadataPayload(
  values: Record<string, RowValues> | undefined,
  groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>,
  selfEditOnly: boolean,
): AdministratorUserMetadataValuesResponse {
  const payload: AdministratorUserMetadataValuesResponse = {}

  for (const group of liveMetadataGroups(groups)) {
    const fields = rowFields(group, selfEditOnly)
    if (fields.length === 0) continue

    const row = buildPayload(values?.[group.slug] ?? {}, fields)
    const fieldValues: Record<string, AdministratorUserMetadataValueResponse> =
      {}
    for (const field of fields) {
      const value = row[field.slug]
      if (Array.isArray(value)) {
        fieldValues[field.slug] = value.filter(
          (item) => typeof item === 'string',
        )
      } else if (typeof value === 'string') {
        fieldValues[field.slug] = value
      } else {
        fieldValues[field.slug] = null
      }
    }
    payload[group.slug] = fieldValues
  }

  return payload
}

/** The message of each field that failed, by its path in the form. */
export function validateMetadata(
  values: Record<string, RowValues> | undefined,
  groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>,
  selfEditOnly: boolean,
): Record<string, string> {
  const errors: Record<string, string> = {}

  for (const group of liveMetadataGroups(groups)) {
    for (const field of editableMetadataFields(group, selfEditOnly)) {
      const result = RowFormSchema.validateField(
        metadataFieldToField(field),
        values?.[group.slug]?.[field.slug] ?? '',
      )
      if (result !== true) errors[metadataFieldPath(group, field)] = result
    }
  }

  return errors
}

/** What the resolver needs from the form: the `metadata` branch. */
export type MetadataFormValues = {
  metadata?: Record<string, RowValues>
}

/**
 * The user form resolver: the Zod one for the fixed fields and, on top of
 * it, the validation of the metadata fields by the groups definition.
 *
 * The dynamic fields have no static schema, and the per-field `rules` are
 * ignored when `useForm` has a `resolver` (`_standards/frontend.md` §4): both
 * live here, in a single resolver.
 */
export function withMetadataValidation<TValues extends FieldValues>(
  base: Resolver<TValues>,
  groups: ReadonlyArray<AdministratorUserMetadataGroupShowResponse>,
  selfEditOnly: boolean,
  read: (values: TValues) => Record<string, RowValues> | undefined,
): Resolver<TValues> {
  return async function resolve(values, context, options) {
    const result = await base(values, context, options)

    const failures = validateMetadata(read(values), groups, selfEditOnly)
    const paths = Object.keys(failures)
    if (paths.length === 0) return result

    const flat: FieldErrors = {}
    for (const path of paths) {
      flat[path] = { type: 'validate', message: failures[path] }
    }

    return {
      values: {},
      errors: { ...result.errors, ...toNestErrors(flat, options) },
    }
  }
}

/**
 * The value as the read screen shows it: the option label instead of the id,
 * the date in the field mask. Empty becomes a dash.
 */
export function metadataDisplayValue(
  field: AdministratorUserMetadataFieldShowResponse,
  stored: AdministratorUserMetadataValueResponse | undefined,
): string {
  const empty = '—'
  if (stored === undefined || stored === null || stored === '') return empty

  const items = [stored].flat()
  if (items.length === 0) return empty

  const labels = items.map((item) => {
    if (field.type === FIELD_TYPE.DROPDOWN)
      return field.dropdown.find((option) => option.id === item)?.label ?? item
    if (field.type === FIELD_TYPE.CATEGORY)
      return findCategoryLabel(item, field.category) ?? item
    if (field.type === FIELD_TYPE.DATE)
      return formatFieldDate(item, field.format)
    return item
  })
  return labels.join(', ')
}
