/**
 * What an agent credential refuses, as domain facts: no HTTP status, no screen
 * text. Each transition returns only its own facts, so each action translates
 * (and documents) only what it can answer (`domain.md` §2).
 */
export type AiAccessIssueError =
  | { readonly code: 'AI_ACCESS_TABLE_TRASHED' }
  | { readonly code: 'AI_ACCESS_TABLE_NOT_KANBAN' }

export type AiAccessRevokeError = {
  readonly code: 'AI_ACCESS_ALREADY_REVOKED'
}

export type AiAccessUseError =
  | { readonly code: 'AI_ACCESS_REVOKED' }
  | { readonly code: 'AI_ACCESS_EXPIRED' }

export type AiAccessError =
  AiAccessIssueError | AiAccessRevokeError | AiAccessUseError
