import { z } from '../../validator.js'
import { DocumentResponse } from '../envelope.js'
import { AdministratorUserGroupShowResponse } from './user-groups.response.js'
import { AdministratorUserShowResponse } from './users.response.js'

/** User <-> workspace link; the authority comes from the `groups` capabilities. */
export const AdministratorWorkspaceMemberShowResponse = DocumentResponse.extend(
  {
    workspace: z.string(),
    /** `null` on a legacy link of a deleted user. */
    user: AdministratorUserShowResponse.nullable(),
    groups: z.array(AdministratorUserGroupShowResponse),
    invitedBy: z.string().nullable(),
  },
)
export type AdministratorWorkspaceMemberShowResponse = z.infer<
  typeof AdministratorWorkspaceMemberShowResponse
>
