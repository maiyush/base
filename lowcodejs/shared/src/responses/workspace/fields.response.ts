import { FIELD_FORMAT } from '../../enums/field-format.js'
import { FIELD_TYPE } from '../../enums/field-type.js'
import type {
  Category,
  FieldConfigurationRelationship,
  FieldLabel,
  FieldPermissions,
  FieldValidationSetting,
} from '../../records/field.js'
import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'

/** An option of a DROPDOWN field, as the API returns it (`color` always present). */
export const WorkspaceFieldDropdownResponse = z.object({
  id: z.string(),
  label: z.string(),
  color: z.string().nullable(),
  /** Slug of the field used to sort the cards of this list in the Kanban. */
  sortField: z.string().nullable().optional(),
  /** Sort direction of the cards of this list in the Kanban. */
  sortDirection: z.enum(['asc', 'desc']).nullable().optional(),
})
export type WorkspaceFieldDropdownResponse = z.infer<
  typeof WorkspaceFieldDropdownResponse
>

/**
 * The FIELD_GROUP a field belongs to, with the group's own fields when the
 * route populates them.
 */
export const WorkspaceFieldGroupRefResponse = z.object({
  _id: z.string().optional(),
  slug: z.string(),
  // The getter resolves the cycle field -> group -> fields at runtime, and the
  // annotation is what TypeScript needs to infer it (zod.dev/api#recursive-objects).
  get fields(): z.ZodOptional<z.ZodArray<typeof WorkspaceFieldShowResponse>> {
    return z.array(WorkspaceFieldShowResponse).optional()
  },
})
export type WorkspaceFieldGroupRefResponse = z.infer<
  typeof WorkspaceFieldGroupRefResponse
>

/** A field of a table. */
export const WorkspaceFieldShowResponse = DocumentResponse.extend({
  name: z.string(),
  slug: z.string(),
  type: z.enum(FIELD_TYPE),
  required: z.boolean(),
  multiple: z.boolean(),
  format: z.enum(FIELD_FORMAT).nullable(),
  /** The value validation rules; at runtime always present (`[]` by default). */
  validations: z.array(z.custom<FieldValidationSetting>()).optional(),
  /** Shows the field in the filter bar (UX config, not a permission). */
  showInFilter: z.boolean(),
  /** FIELD_GROUP child: offered in "Gerenciar campos" of the parent list. */
  showInParentList: z.boolean().optional(),
  /** FIELD_GROUP child: whether the column renders in the parent list. */
  visibleInParentList: z.boolean().optional(),
  /** Visibility per context; `null` only in documents not backfilled yet. */
  permissions: z.custom<FieldPermissions>().nullable().optional(),
  widthInForm: z.number().nullable(),
  widthInList: z.number().nullable(),
  widthInDetail: z.number().nullable(),
  /** Chips shown before summarizing the rest as "+N"; `null` = no limit. */
  visibleChipsLimit: z.number().nullable().optional(),
  tip: z.string().nullable().optional(),
  htmlContent: z.string().optional(),
  defaultValue: z.union([z.string(), z.array(z.string())]).nullable(),
  locked: z.boolean().optional(),
  native: z.boolean().optional(),
  /** Custom label per display context; `name` stays original (it controls the slug). */
  label: z.custom<FieldLabel>().nullable().optional(),
  relationship: z.custom<FieldConfigurationRelationship>().nullable(),
  dropdown: z.array(WorkspaceFieldDropdownResponse),
  allowCustomDropdownOptions: z.boolean().optional(),
  allowCreateRelationshipRecords: z.boolean().optional(),
  /** USER field: stores the signed-in user when no id comes in the payload. */
  fillWithCurrentUserWhenEmpty: z.boolean().optional(),
  /** USER_GROUP field: stores the signed-in user's direct groups when no id comes. */
  fillWithCurrentUserGroupsWhenEmpty: z.boolean().optional(),
  category: z.array(z.custom<Category>()),
  get group(): z.ZodNullable<typeof WorkspaceFieldGroupRefResponse> {
    return WorkspaceFieldGroupRefResponse.nullable()
  },
})
export type WorkspaceFieldShowResponse = z.infer<
  typeof WorkspaceFieldShowResponse
>
