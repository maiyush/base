import { identifier, objectId, z } from '../../validator.js'

/** The schema pieces of administrator/workspace-members: Zod factories its validators share. */
export class AdministratorWorkspaceMembersSchemas {
  /**
   * Entry of the `members` resource (members of an environment): one validator per
   * action (`backend.md` §3).
   */
  static readonly workspaceMemberInviteBody = () => {
    return {
      user: objectId(),
      groups: z.array(objectId()).min(1),
    }
  }

  static readonly workspaceMemberUpdateBody = () => {
    return {
      groups: z.array(objectId()).min(1),
    }
  }

  static readonly workspaceMemberParams = () => {
    return {
      _id: objectId(),
      userId: objectId(),
    }
  }
}

export type AdministratorWorkspaceMemberInvitePayload = z.infer<
  typeof AdministratorWorkspaceMemberInviteValidator
>['body']

export type AdministratorWorkspaceMemberUpdateGroupsPayload = z.infer<
  typeof AdministratorWorkspaceMemberUpdateGroupsValidator
>['body']

// ── One validator per action (`backend.md` §3) ─────────────────────────

export const AdministratorWorkspaceMemberInviteValidator = z.object({
  params: z.object(identifier()),
  body: z.object(
    AdministratorWorkspaceMembersSchemas.workspaceMemberInviteBody(),
  ),
})

export const AdministratorWorkspaceMemberListValidator = z.object(identifier())

export const AdministratorWorkspaceMemberRemoveValidator = z.object(
  AdministratorWorkspaceMembersSchemas.workspaceMemberParams(),
)

export const AdministratorWorkspaceMemberUpdateGroupsValidator = z.object({
  params: z.object(
    AdministratorWorkspaceMembersSchemas.workspaceMemberParams(),
  ),
  body: z.object(
    AdministratorWorkspaceMembersSchemas.workspaceMemberUpdateBody(),
  ),
})

export type AdministratorWorkspaceMemberRemovePayload = z.infer<
  typeof AdministratorWorkspaceMemberRemoveValidator
>
