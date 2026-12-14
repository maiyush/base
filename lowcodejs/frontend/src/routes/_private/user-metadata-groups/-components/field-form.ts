import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import type { UserMetadataFieldCreateInput } from '#/integrations/tanstack-query/mutations/user-metadata-group'
import { FIELD_TYPE } from '#/lib/entity'
import { defaultFormatForFieldType } from '#/lib/field-form-defaults'
import { FIELD_NAME_MAX_LENGTH } from '#/lib/field-slug'
import { FIELD_TYPE_OPTIONS } from '#/lib/labels'
import { enumOf, z } from '@lowcodejs/shared'
import type {
  AdministratorUserMetadataFieldShowResponse,
  AdministratorUserMetadataFieldUpdatePayload,
  Category,
  FieldValidationSetting,
  Infer,
  WorkspaceFieldDropdownResponse,
} from '@lowcodejs/shared'

/**
 * The dialog that creates and edits a metadata field (on edit the type comes
 * filled and locked); the body is `AdministratorUserMetadataFieldCreateValidator`
 * or `AdministratorUserMetadataFieldUpdateValidator`.
 *
 * `dropdown`, `category` and `validations` are free values: their shape belongs
 * to the editor that draws them, and the server checks it again.
 */
export const UserMetadataFieldFormValidator = FormSchema.requiredForFieldType(
  FormSchema.requiredForFieldType(
    FormSchema.requiredForFieldType(
      z.object({
        type: FormSchema.fieldTypeChosen(),
        name: z.string().trim().min(1).max(FIELD_NAME_MAX_LENGTH),
        format: enumOf(FormSchema.FIELD_FORMAT_CHOICES).optional(),
        required: z.boolean(),
        multiple: z.boolean(),
        validations:
          FormSchema.editorShape<Array<FieldValidationSetting>>().nullish(),
        dropdown:
          FormSchema.editorShape<
            Array<WorkspaceFieldDropdownResponse>
          >().nullish(),
        category: FormSchema.editorShape<Array<Category>>().nullish(),
        widthInForm: z.number(),
        selfEdit: z.boolean(),
        visibleInList: z.boolean(),
      }),
      'format',
      FIELD_TYPE.TEXT_SHORT,
      FIELD_TYPE.TEXT_LONG,
      FIELD_TYPE.DATE,
    ),
    'dropdown',
    FIELD_TYPE.DROPDOWN,
  ),
  'category',
  FIELD_TYPE.CATEGORY,
)

export type MetadataFieldFormValues = Infer<
  typeof UserMetadataFieldFormValidator
>

/**
 * The types that fit a user (decision #44). The others of `Field.allowedInGroup`
 * point to another aggregate (user, file, relationship) and stay out.
 */
const ALLOWED_TYPES: ReadonlyArray<string> = [
  FIELD_TYPE.TEXT_SHORT,
  FIELD_TYPE.TEXT_LONG,
  FIELD_TYPE.DATE,
  FIELD_TYPE.DROPDOWN,
  FIELD_TYPE.CATEGORY,
]

/** The types the selector hides. */
export const BLOCKED_METADATA_TYPES: ReadonlyArray<string> =
  FIELD_TYPE_OPTIONS.map((option) => option.value).filter(
    (type) => !ALLOWED_TYPES.includes(type),
  )

/** The rules that count table rows: the user has no table. */
export const EXCLUDED_METADATA_RULES: ReadonlyArray<string> = [
  'IS_UNIQUE',
  'ARE_UNIQUE_VALUES',
]

/**
 * The type that picks a format (text and date), or `null` when the type has none.
 * The format selector asks for the already narrowed type.
 */
export function formatFieldType(
  type: string,
):
  | typeof FIELD_TYPE.TEXT_SHORT
  | typeof FIELD_TYPE.TEXT_LONG
  | typeof FIELD_TYPE.DATE
  | null {
  if (type === FIELD_TYPE.TEXT_SHORT) return FIELD_TYPE.TEXT_SHORT
  if (type === FIELD_TYPE.TEXT_LONG) return FIELD_TYPE.TEXT_LONG
  if (type === FIELD_TYPE.DATE) return FIELD_TYPE.DATE
  return null
}

export const METADATA_FIELD_FORM_FIELDS = [
  'type',
  'name',
  'format',
  'required',
  'multiple',
  'validations',
  'dropdown',
  'category',
  'selfEdit',
  'visibleInList',
] as const

export const metadataFieldCreateDefaults: MetadataFieldFormValues = {
  type: '',
  name: '',
  format: '',
  required: false,
  multiple: false,
  validations: [],
  dropdown: [],
  category: [],
  widthInForm: 50,
  selfEdit: false,
  visibleInList: false,
}

/** The edit form, from the stored field. */
export function metadataFieldToFormValues(
  field: AdministratorUserMetadataFieldShowResponse,
): MetadataFieldFormValues {
  return {
    type: field.type,
    name: field.name,
    format: field.format ?? defaultFormatForFieldType(field.type),
    required: field.required,
    multiple: field.multiple,
    validations: field.validations,
    dropdown: field.dropdown,
    category: field.category,
    widthInForm: field.widthInForm,
    selfEdit: field.permissions.selfEdit,
    visibleInList: field.permissions.visibleInList,
  }
}

/** The create body: an empty format is not sent. */
export function metadataFieldCreatePayload(
  groupId: string,
  values: MetadataFieldFormValues,
  type: UserMetadataFieldCreateInput['type'],
): UserMetadataFieldCreateInput {
  const payload: UserMetadataFieldCreateInput = {
    _id: groupId,
    name: values.name,
    type,
    required: values.required,
    multiple: values.multiple,
    validations: values.validations ?? [],
    widthInForm: values.widthInForm,
    permissions: {
      selfEdit: values.selfEdit,
      visibleInList: values.visibleInList,
    },
  }
  if (values.format) payload.format = values.format
  if (type === FIELD_TYPE.DROPDOWN) payload.dropdown = values.dropdown ?? []
  if (type === FIELD_TYPE.CATEGORY) payload.category = values.category ?? []
  return payload
}

/** The edit body; the type and the slug do not change. */
export function metadataFieldUpdatePayload(
  groupId: string,
  field: AdministratorUserMetadataFieldShowResponse,
  values: MetadataFieldFormValues,
): AdministratorUserMetadataFieldUpdatePayload {
  const payload: AdministratorUserMetadataFieldUpdatePayload = {
    _id: groupId,
    slug: field.slug,
    name: values.name,
    required: values.required,
    multiple: values.multiple,
    validations: values.validations ?? [],
    permissions: {
      selfEdit: values.selfEdit,
      visibleInList: values.visibleInList,
    },
  }
  if (values.format) payload.format = values.format
  if (field.type === FIELD_TYPE.DROPDOWN)
    payload.dropdown = values.dropdown ?? []
  if (field.type === FIELD_TYPE.CATEGORY)
    payload.category = values.category ?? []
  return payload
}
