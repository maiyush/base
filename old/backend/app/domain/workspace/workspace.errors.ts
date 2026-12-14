/**
 * What a workspace refuses, as domain facts: no HTTP status, no screen text.
 * Each transition returns only its own facts, so each action translates (and
 * documents) only what it can answer (`domain.md` §2).
 */

/** Why a slug cannot be taken: a live workspace holds it, or a trashed one. */
export type WorkspaceSlugError =
  | { readonly code: 'WORKSPACE_SLUG_TAKEN' }
  | { readonly code: 'WORKSPACE_SLUG_TRASHED' }

export type WorkspaceArchiveError =
  | { readonly code: 'WORKSPACE_ALREADY_TRASHED' }
  | { readonly code: 'WORKSPACE_IS_DEFAULT' }

/** Restored or deleted for good only from the trash. */
export type WorkspaceNotTrashedError = {
  readonly code: 'WORKSPACE_NOT_TRASHED'
}

export type WorkspacePurgeError =
  WorkspaceNotTrashedError | { readonly code: 'WORKSPACE_IS_DEFAULT' }

export type WorkspaceError =
  | WorkspaceSlugError
  | WorkspaceArchiveError
  | WorkspaceNotTrashedError
  | WorkspacePurgeError
