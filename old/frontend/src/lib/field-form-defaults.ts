import { FormSchema } from '#/integrations/react-hook-form/form-schema'
import type { FieldFormatChoice } from '#/integrations/react-hook-form/form-schema'
import { RELATIONSHIP_ON_DELETE, enumOf, z } from '@lowcodejs/shared'
import type {
  Category,
  FieldValidationSetting,
  Infer,
  RelationshipLabelPart,
  WorkspaceFieldDropdownResponse,
} from '@lowcodejs/shared'

import { FIELD_FORMAT, FIELD_TYPE } from './entity'
import {
  FIELD_NAME_MAX_LENGTH,
  FIELD_SLUG_MAX_LENGTH,
  FIELD_SLUG_MIN_LENGTH,
  FIELD_SLUG_PATTERN,
} from './field-slug'
import { buildFieldPermissions } from './permission'

/** Optional untrimmed text: the form starts it as `''`. */
function optionalPlainText(maxLength: number): z.ZodOptional<z.ZodString> {
  return z.string().max(maxLength).optional()
}

/**
 * The field form; create and edit have the same fields. The body is
 * `WorkspaceFieldCreateValidator` / `WorkspaceFieldUpdateValidator`.
 *
 * No default on any field: the initial value comes from `defaultValues`, and a
 * default in the schema would make the input type diverge from the output one in
 * `useForm`.
 *
 * `validations`, `dropdown`, `category` and `labelParts` are free values: their
 * shape belongs to the editor that draws them (tree, options list, per-field
 * rules), and enumerating it here would mean keeping a copy of another
 * component's grammar.
 */
const fieldFormFields = {
  name: z.string().trim().min(1).max(FIELD_NAME_MAX_LENGTH),
  slug: z
    .string()
    .trim()
    .min(FIELD_SLUG_MIN_LENGTH)
    .max(FIELD_SLUG_MAX_LENGTH)
    .regex(FIELD_SLUG_PATTERN),
  tip: optionalPlainText(500),
  label: z.object({
    list: optionalPlainText(120),
    filter: optionalPlainText(120),
    form: optionalPlainText(120),
    detail: optionalPlainText(120),
  }),
  type: FormSchema.fieldTypeChosen(),
  format: enumOf(FormSchema.FIELD_FORMAT_CHOICES).optional(),
  validations:
    FormSchema.editorShape<Array<FieldValidationSetting>>().nullish(),
  defaultValue: FormSchema.editorShape<string | Array<string>>().nullish(),
  dropdown:
    FormSchema.editorShape<Array<WorkspaceFieldDropdownResponse>>().nullish(),
  category: FormSchema.editorShape<Array<Category>>().nullish(),
  allowCustomDropdownOptions: z.boolean(),
  allowCreateRelationshipRecords: z.boolean(),
  fillWithCurrentUserWhenEmpty: z.boolean(),
  fillWithCurrentUserGroupsWhenEmpty: z.boolean(),
  relationship: z.object({
    // `.optional()` like the siblings: without it the built-in `required` fails the
    // empty value of ANY field type, and the error lands on a field the screen only
    // draws for RELATIONSHIP; submit stuck with nothing visible. The value
    // is required by the refinement below, which runs even when it is missing.
    tableId: FormSchema.text().optional(),
    tableSlug: FormSchema.text().optional(),
    fieldId: FormSchema.text().optional(),
    fieldSlug: FormSchema.text().optional(),
    order: z.enum(['', 'asc', 'desc']).optional(),
    customLabel: z.boolean(),
    labelParts:
      FormSchema.editorShape<Array<RelationshipLabelPart>>().nullish(),
    labelSeparator: optionalPlainText(255),
    sourceVisible: z.boolean(),
    mirrorMultiple: z.boolean(),
    mirrorVisible: z.boolean(),
    mirrorLabel: optionalPlainText(255),
    onDelete: z.enum(RELATIONSHIP_ON_DELETE),
    formMode: z.enum(['select', 'manage']),
    max: z.number().int().min(1).nullable(),
  }),
  multiple: z.boolean(),
  showInFilter: z.boolean(),
  showInParentList: z.boolean(),
  permissions: z.object({
    list: FormSchema.permissionBinding(),
    form: FormSchema.permissionBinding(),
    detail: FormSchema.permissionBinding(),
  }),
  required: z.boolean(),
  widthInForm: z.number(),
  widthInList: z.number(),
  visibleChipsLimit: z.number().int().min(1).nullable(),
  htmlContent: optionalPlainText(500_000),
}

/**
 * The conditional rules per type (required format in text and date, options in the
 * dropdown, tree in the category, table and order in the relationship): each one
 * reports on the **field itself**, with the root `type` as the condition.
 */
function withFieldTypeRules<TShape extends z.ZodRawShape>(
  schema: z.ZodObject<TShape>,
): z.ZodObject<TShape> {
  const rules: ReadonlyArray<[string, ...Array<string>]> = [
    ['format', FIELD_TYPE.TEXT_SHORT, FIELD_TYPE.TEXT_LONG, FIELD_TYPE.DATE],
    ['dropdown', FIELD_TYPE.DROPDOWN],
    ['category', FIELD_TYPE.CATEGORY],
    ['relationship.tableId', FIELD_TYPE.RELATIONSHIP],
    ['relationship.order', FIELD_TYPE.RELATIONSHIP],
  ]
  return rules.reduce(
    (current, [field, ...types]) =>
      FormSchema.requiredForFieldType(current, field, ...types),
    schema,
  )
}

/** The create screen. */
export const FieldFormValidator = withFieldTypeRules(z.object(fieldFormFields))

/** The edit screen: it adds `trashed`, which the removed field screen toggles. */
export const FieldUpdateFormValidator = withFieldTypeRules(
  z.object({ ...fieldFormFields, trashed: z.boolean() }),
)

/**
 * The native field screen: only the label is editable. `name`, `slug` and
 * `type` are fixed and must not fail the form; a native slug like `createdAt`
 * or `_id` does not pass the user slug rule. The other fields stay in the schema,
 * without rules, so the submit stays complete.
 */
export const FieldNativeFormValidator = z.object({
  ...fieldFormFields,
  trashed: z.boolean(),
  name: z.string().max(FIELD_NAME_MAX_LENGTH),
  slug: z.string().max(FIELD_SLUG_MAX_LENGTH),
  type: enumOf(FormSchema.FIELD_TYPE_CHOICES),
})

type FieldCreateFormValues = Infer<typeof FieldFormValidator>
type FieldUpdateFormValues = Infer<typeof FieldUpdateFormValidator>

/**
 * The field form defaults. Create and edit declared the same 46
 * lines, differing in two points, and nothing warned when a new field
 * went into only one of the two.
 *
 * They live here, and not next to one of the forms, because two routes use them.
 */
export const fieldCreateFormDefaultValues: FieldCreateFormValues = {
  name: '',
  slug: '',
  tip: '',
  label: { list: '', filter: '', form: '', detail: '' },
  type: '',
  format: '',
  validations: [],
  defaultValue: '',
  dropdown: [],
  allowCustomDropdownOptions: false,
  allowCreateRelationshipRecords: false,
  fillWithCurrentUserWhenEmpty: false,
  fillWithCurrentUserGroupsWhenEmpty: false,
  relationship: {
    tableId: '',
    tableSlug: '',
    fieldId: '',
    fieldSlug: '',
    order: 'asc',
    customLabel: false,
    labelParts: [],
    labelSeparator: ' - ',
    sourceVisible: true,
    mirrorMultiple: false,
    mirrorVisible: false,
    mirrorLabel: '',
    onDelete: 'SET_NULL',
    formMode: 'select',
    max: null,
  },
  category: [],
  multiple: false,
  showInFilter: true,
  showInParentList: false,
  permissions: buildFieldPermissions(true, true, true),
  required: false,
  widthInForm: 50,
  widthInList: 10,
  visibleChipsLimit: null,
  htmlContent: '',
}

/**
 * Edit starts from the same defaults. The two differences are intentional: a
 * new field starts in the filter, an existing one does not enter it by itself; and only
 * edit knows the trash.
 */
export const fieldUpdateFormDefaultValues: FieldUpdateFormValues = {
  ...fieldCreateFormDefaultValues,
  showInFilter: false,
  trashed: false,
}

/**
 * The format the field gets when the type is picked. The format select is
 * required for these types: without a starting value, whoever did not open the select
 * saw "Criar" reject the field.
 */
const DEFAULT_FORMAT_BY_FIELD_TYPE: Record<string, FieldFormatChoice> = {
  [FIELD_TYPE.TEXT_SHORT]: FIELD_FORMAT.ALPHA_NUMERIC,
  [FIELD_TYPE.TEXT_LONG]: FIELD_FORMAT.PLAIN_TEXT,
  [FIELD_TYPE.DATE]: FIELD_FORMAT.DD_MM_YYYY,
}

export function defaultFormatForFieldType(type: string): FieldFormatChoice {
  return DEFAULT_FORMAT_BY_FIELD_TYPE[type] ?? ''
}
