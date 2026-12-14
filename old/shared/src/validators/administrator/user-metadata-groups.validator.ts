import { FIELD_FORMATS } from '../../enums/field-format.js'
import { FIELD_TYPES } from '../../enums/field-type.js'
import type { Merge } from '../../merge.js'
import { objectId } from '../../validator.js'
import {
  enumOf,
  identifier,
  optionalText,
  requiredText,
  withDefault,
  z,
  optionalField,
} from '../../validator.js'
import {
  categoryTree,
  fieldDropdown,
  fieldFormat,
  fieldValidation,
  fieldValidations,
} from '../workspace/fields.validator.js'

/**
 * The input contract of the user metadata groups and of their fields, the same
 * on the screen and on the API (_standards/architecture.md §10). Reorder,
 * show and the deletes only the API validates: they
 * follow below, in this same file.
 */

/** Who may touch the field besides the master. */
function metadataFieldPermissions() {
  return z.object({
    selfEdit: z.boolean().optional(),
    visibleInList: z.boolean().optional(),
  })
}

/** Width of the field in the form, in percent. */
function metadataFieldWidth() {
  return z.number().min(10).max(100).optional()
}

export function metadataGroupCreateBody() {
  return {
    name: requiredText(),
    description: optionalText(500),
    active: z.boolean().optional(),
  }
}

export function metadataGroupUpdateBody() {
  return {
    name: optionalField(requiredText()),
    description: optionalText(500),
    active: z.boolean().optional(),
  }
}

export function metadataFieldCreateBody() {
  return {
    name: requiredText(),
    type: enumOf(FIELD_TYPES),
    required: z.boolean().optional(),
    multiple: z.boolean().optional(),
    format: fieldFormat(),
    validations: fieldValidations(),
    dropdown: withDefault(z.array(fieldDropdown()), []),
    // The tree is recursive: the schema checks its shape by predicate and the
    // type is `Category[]`.
    category: withDefault(categoryTree(), []),
    widthInForm: metadataFieldWidth(),
    permissions: metadataFieldPermissions().optional(),
  }
}

/**
 * No defaults: on update an absent key is "leave it", and `null` or `[]` is a
 * value to write.
 */
export function metadataFieldUpdateBody() {
  return {
    name: optionalField(requiredText()),
    required: z.boolean().optional(),
    multiple: z.boolean().optional(),
    format: enumOf(FIELD_FORMATS).nullable().optional(),
    validations: z.array(fieldValidation()).optional(),
    dropdown: z.array(fieldDropdown()).optional(),
    category: categoryTree().optional(),
    widthInForm: metadataFieldWidth(),
    permissions: metadataFieldPermissions().optional(),
    position: z.number().int().min(0).optional(),
  }
}

/** `:_id` of the group and `:slug` of its field. */
export function metadataFieldParams() {
  return { ...identifier(), slug: requiredText() }
}

export const AdministratorUserMetadataGroupCreateValidator = z.object(
  metadataGroupCreateBody(),
)
export type AdministratorUserMetadataGroupCreatePayload = z.infer<
  typeof AdministratorUserMetadataGroupCreateValidator
>

export const AdministratorUserMetadataGroupUpdateValidator = z.object({
  params: z.object(identifier()),
  body: z.object(metadataGroupUpdateBody()),
})
export type AdministratorUserMetadataGroupUpdatePayload = Merge<
  z.infer<typeof AdministratorUserMetadataGroupUpdateValidator>['params'],
  z.infer<typeof AdministratorUserMetadataGroupUpdateValidator>['body']
>

export const AdministratorUserMetadataFieldCreateValidator = z.object({
  params: z.object(identifier()),
  body: z.object(metadataFieldCreateBody()),
})
export type AdministratorUserMetadataFieldCreatePayload = Merge<
  z.infer<typeof AdministratorUserMetadataFieldCreateValidator>['params'],
  z.infer<typeof AdministratorUserMetadataFieldCreateValidator>['body']
>

export const AdministratorUserMetadataFieldUpdateValidator = z.object({
  params: z.object(metadataFieldParams()),
  body: z.object(metadataFieldUpdateBody()),
})
export type AdministratorUserMetadataFieldUpdatePayload = Merge<
  z.infer<typeof AdministratorUserMetadataFieldUpdateValidator>['params'],
  z.infer<typeof AdministratorUserMetadataFieldUpdateValidator>['body']
>

/** The pieces of administrator/user-metadata-groups only the API validates. */
export class AdministratorUserMetadataGroupsSchemas {
  static readonly reorderBody = () => {
    return {
      items: z
        .array(
          z.object({
            _id: objectId(),
            order: z.number().int().min(0),
          }),
        )
        .min(1),
    }
  }
}

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorUserMetadataGroupShowValidator =
  z.object(identifier())

export const AdministratorUserMetadataGroupDeleteValidator =
  z.object(identifier())

export const AdministratorUserMetadataGroupReorderValidator = z.object(
  AdministratorUserMetadataGroupsSchemas.reorderBody(),
)

export const AdministratorUserMetadataGroupFieldDeleteValidator = z.object(
  metadataFieldParams(),
)

export type AdministratorUserMetadataGroupShowPayload = z.infer<
  typeof AdministratorUserMetadataGroupShowValidator
>
export type AdministratorUserMetadataGroupDeletePayload = z.infer<
  typeof AdministratorUserMetadataGroupDeleteValidator
>
export type AdministratorUserMetadataGroupReorderPayload = z.infer<
  typeof AdministratorUserMetadataGroupReorderValidator
>
export type AdministratorUserMetadataGroupFieldDeletePayload = z.infer<
  typeof AdministratorUserMetadataGroupFieldDeleteValidator
>
