import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'

/** A permission (capability) as a group carries it. */
export const AdministratorPermissionShowResponse = DocumentResponse.extend({
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
})
export type AdministratorPermissionShowResponse = z.infer<
  typeof AdministratorPermissionShowResponse
>

/** A user group, with its permissions populated. */
export const AdministratorUserGroupShowResponse = DocumentResponse.extend({
  name: z.string(),
  slug: z.string(),
  description: z.string().nullable(),
  permissions: z.array(AdministratorPermissionShowResponse),
  /** Ids of the encompassed groups: whoever belongs to this group inherits their access. */
  encompasses: z.array(z.string()),
})
export type AdministratorUserGroupShowResponse = z.infer<
  typeof AdministratorUserGroupShowResponse
>
