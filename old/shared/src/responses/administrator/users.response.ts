import { USER_STATUS } from '../../enums/auth.js'
import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'
import { AdministratorUserGroupShowResponse } from './user-groups.response.js'

/**
 * The value of a metadata field: text, an ISO date or a list of ids (dropdown
 * and category). Narrower than the `unknown` of the stored record, so it stays
 * a JSON value.
 */
export const AdministratorUserMetadataValueResponse = z.union([
  z.string(),
  z.null(),
  z.array(z.string()),
])
export type AdministratorUserMetadataValueResponse = z.infer<
  typeof AdministratorUserMetadataValueResponse
>

/** The value of each metadata field, by group slug and then field slug. */
export const AdministratorUserMetadataValuesResponse = z.record(
  z.string(),
  z.record(z.string(), AdministratorUserMetadataValueResponse),
)
export type AdministratorUserMetadataValuesResponse = z.infer<
  typeof AdministratorUserMetadataValuesResponse
>

/**
 * A user account. `password` is not here: no route returns the hash, and the
 * password only travels the opposite way, through the create and change payloads.
 */
export const AdministratorUserShowResponse = DocumentResponse.extend({
  name: z.string(),
  email: z.string(),
  status: z.enum(USER_STATUS),
  /** Main group (defines the role in the system). */
  group: AdministratorUserGroupShowResponse,
  /** The additional groups (multi-group). */
  groups: z.array(AdministratorUserGroupShowResponse),
  /** Area capabilities resolved by the backend (`MANAGE_*` permission slugs). */
  capabilities: z.array(z.string()).optional(),
  /**
   * Group closure resolved by the backend on the current plane: the set the
   * server uses to evaluate the GROUP binding. The client reads it, never recomputes it.
   */
  groupIds: z.array(z.string()).optional(),
  notificationsEnabled: z.boolean(),
  /** Values of the metadata groups; only what still has a definition. */
  metadata: AdministratorUserMetadataValuesResponse.optional(),
})
export type AdministratorUserShowResponse = z.infer<
  typeof AdministratorUserShowResponse
>

/**
 * The user as the pickers see it: `/users/lookup` returns only `_id` and `name`;
 * `email` comes only from the admin list.
 */
export const AdministratorUserLookupResponse = z.object({
  _id: z.string(),
  name: z.string(),
  email: z.string().optional(),
})
export type AdministratorUserLookupResponse = z.infer<
  typeof AdministratorUserLookupResponse
>
