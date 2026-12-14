import { FIELD_FORMAT } from '../../enums/field-format.js'
import { FIELD_TYPE } from '../../enums/field-type.js'
import type { Category, FieldValidationSetting } from '../../records/field.js'
import type { UserMetadataFieldPermissions } from '../../records/user-metadata-group.js'
import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'
import { WorkspaceFieldDropdownResponse } from '../workspace/fields.response.js'

/** A field of a user metadata group (decision #44). */
export const AdministratorUserMetadataFieldShowResponse = z.object({
  slug: z.string(),
  name: z.string(),
  type: z.enum(FIELD_TYPE),
  required: z.boolean(),
  multiple: z.boolean(),
  format: z.enum(FIELD_FORMAT).nullable(),
  validations: z.array(z.custom<FieldValidationSetting>()),
  dropdown: z.array(WorkspaceFieldDropdownResponse),
  category: z.array(z.custom<Category>()),
  widthInForm: z.number(),
  permissions: z.custom<UserMetadataFieldPermissions>(),
})
export type AdministratorUserMetadataFieldShowResponse = z.infer<
  typeof AdministratorUserMetadataFieldShowResponse
>

/** A group of fields that extends the user of the installation. */
export const AdministratorUserMetadataGroupShowResponse =
  DocumentResponse.extend({
    slug: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    order: z.number(),
    active: z.boolean(),
    fields: z.array(AdministratorUserMetadataFieldShowResponse),
  })
export type AdministratorUserMetadataGroupShowResponse = z.infer<
  typeof AdministratorUserMetadataGroupShowResponse
>
