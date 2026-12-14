/**
 * What a membership refuses, as domain facts: no HTTP status, no screen text
 * (`domain.md` §2).
 */
export type WorkspaceMemberInviteError = {
  readonly code: 'WORKSPACE_MEMBER_EXISTS'
}

export type WorkspaceMemberError = WorkspaceMemberInviteError
