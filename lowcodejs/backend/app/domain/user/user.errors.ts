/**
 * What an account refuses, as domain facts: no HTTP status, no screen text.
 * Each transition returns only its own facts, so each action translates (and
 * documents) only what it can answer (`domain.md` §2).
 */
export type UserGroupError = { readonly code: 'USER_GROUP_NOT_INFORMED' }

/** The account is disabled: it opens and renews no session. */
export type UserSessionError = { readonly code: 'USER_INACTIVE' }

export type UserDeactivateSelfError = {
  readonly code: 'USER_CANNOT_DEACTIVATE_SELF'
}

export type UserTrashSelfError = { readonly code: 'USER_CANNOT_TRASH_SELF' }

export type UserDeleteSelfError = { readonly code: 'USER_CANNOT_DELETE_SELF' }

export type UserTrashError = { readonly code: 'USER_ALREADY_TRASHED' }

/** Restored or deleted for good only from the trash. */
export type UserRestoreError = { readonly code: 'USER_NOT_TRASHED' }

/** There is no e-mail waiting for confirmation. */
export type UserEmailChangeError = {
  readonly code: 'USER_EMAIL_CHANGE_NOT_PENDING'
}

export type UserError =
  | UserGroupError
  | UserSessionError
  | UserDeactivateSelfError
  | UserTrashSelfError
  | UserDeleteSelfError
  | UserTrashError
  | UserRestoreError
  | UserEmailChangeError
