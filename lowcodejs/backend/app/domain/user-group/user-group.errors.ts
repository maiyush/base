import { type Role } from '@lowcodejs/shared'

/**
 * What a user group refuses, as domain facts: no HTTP status, no screen text.
 * Each transition returns only its own facts, so each action translates (and
 * documents) only what it can answer (`domain.md` §2).
 */

/** A reference list that names a missing or trashed permission or group. */
export type UserGroupReferenceField = 'permissions' | 'encompasses'

type ReferenceNotFound = {
  readonly code: 'USER_GROUP_REFERENCE_NOT_FOUND'
  readonly field: UserGroupReferenceField
}

type PermissionsRequired = { readonly code: 'USER_GROUP_PERMISSIONS_REQUIRED' }

/** Inheriting a system role through `encompasses` is privilege escalation. */
type EncompassesSystem = {
  readonly code: 'USER_GROUP_ENCOMPASSES_SYSTEM'
  readonly role: Role
}

/** What the reference lists of a create or an edit refuse. */
export type UserGroupReferenceError = ReferenceNotFound | EncompassesSystem

export type UserGroupCreateError =
  | { readonly code: 'USER_GROUP_SLUG_RESERVED' }
  | { readonly code: 'USER_GROUP_SLUG_TAKEN' }
  | PermissionsRequired
  | UserGroupReferenceError

export type UserGroupChangeError =
  | PermissionsRequired
  | UserGroupReferenceError
  | { readonly code: 'USER_GROUP_SELF_REFERENCE' }
  | { readonly code: 'USER_GROUP_CYCLE' }

/** A system group is neither edited nor restored by hand. */
export type UserGroupProtectedError = {
  readonly code: 'USER_GROUP_SYSTEM_PROTECTED'
}

/** Editing a group of one's own closure is editing one's own authority. */
export type UserGroupOwnError = { readonly code: 'USER_GROUP_OWN_GROUP' }

export type UserGroupRemoveError =
  UserGroupProtectedError | { readonly code: 'USER_GROUP_HAS_MEMBERS' }

export type UserGroupSlugError = { readonly code: 'USER_GROUP_SLUG_TAKEN' }

export type UserGroupTrashError = {
  readonly code: 'USER_GROUP_ALREADY_TRASHED'
}

/** Restored or deleted for good only from the trash. */
export type UserGroupNotTrashedError = {
  readonly code: 'USER_GROUP_NOT_TRASHED'
}

export type UserGroupError =
  | UserGroupCreateError
  | UserGroupChangeError
  | UserGroupProtectedError
  | UserGroupOwnError
  | UserGroupRemoveError
  | UserGroupSlugError
  | UserGroupTrashError
  | UserGroupNotTrashedError
