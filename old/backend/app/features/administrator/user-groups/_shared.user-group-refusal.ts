import type { Translate } from '#core/i18n'
import type {
  UserGroupChangeError,
  UserGroupCreateError,
  UserGroupNotTrashedError,
  UserGroupOwnError,
  UserGroupProtectedError,
  UserGroupReferenceError,
  UserGroupRemoveError,
  UserGroupTrashError,
} from '#domain/user-group/user-group.errors'
import HTTPException from '#exceptions/http.exception'
import { SYSTEM_GROUP_METADATA } from '#services/user-group/user-group.service'

/**
 * The user group facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */

/**
 * Literal message and code: the `openapi:generate` reads them from the call.
 * A field validation, like the validator `minLength`: 422, not 400.
 */
function permissionsRequiredException(t: Translate): HTTPException {
  return HTTPException.UnprocessableEntity(
    t('user_group.permission_required'),
    'INVALID_PARAMETERS',
    {
      permissions: t('user_group.permission_required'),
    },
  )
}

function referenceException(
  t: Translate,
  error: UserGroupReferenceError,
): HTTPException {
  if (error.code === 'USER_GROUP_REFERENCE_NOT_FOUND')
    return HTTPException.BadRequest(
      t('user_group.reference_not_found'),
      'USER_GROUP_REFERENCE_NOT_FOUND',
      { [error.field]: t('user_group.reference_not_found') },
    )

  // The pt-BR name of the role, the one `ensureSystemGroups` writes.
  const name = SYSTEM_GROUP_METADATA[error.role].name
  return HTTPException.UnprocessableEntity(
    t({ key: 'user_group.cannot_include_system_group', params: { name } }),
    'VALIDATION_ERROR',
    {
      encompasses: t({
        key: 'user_group.field_error_system_group',
        params: { name },
      }),
    },
  )
}

export function userGroupCreateException(
  t: Translate,
  error: UserGroupCreateError,
): HTTPException {
  if (
    error.code === 'USER_GROUP_REFERENCE_NOT_FOUND' ||
    error.code === 'USER_GROUP_ENCOMPASSES_SYSTEM'
  )
    return referenceException(t, error)

  const BY_CODE = {
    // 403, the same status as `encompasses` reaching a system group: one code.
    USER_GROUP_SLUG_RESERVED: (): HTTPException =>
      HTTPException.Forbidden(
        t('user_group.system_group_name_reserved'),
        'SYSTEM_GROUP_PROTECTED',
        { name: t('user_group.system_group_name_reserved') },
      ),
    USER_GROUP_SLUG_TAKEN: (): HTTPException =>
      HTTPException.Conflict(t('user_group.group_exists'), 'GROUP_EXISTS', {
        name: t('user_group.group_exists'),
      }),
    USER_GROUP_PERMISSIONS_REQUIRED: (): HTTPException =>
      permissionsRequiredException(t),
  } satisfies Record<
    Exclude<UserGroupCreateError, UserGroupReferenceError>['code'],
    () => HTTPException
  >

  return BY_CODE[error.code]()
}

export function userGroupChangeException(
  t: Translate,
  error: UserGroupChangeError,
): HTTPException {
  if (
    error.code === 'USER_GROUP_REFERENCE_NOT_FOUND' ||
    error.code === 'USER_GROUP_ENCOMPASSES_SYSTEM'
  )
    return referenceException(t, error)

  const BY_CODE = {
    USER_GROUP_PERMISSIONS_REQUIRED: (): HTTPException =>
      permissionsRequiredException(t),
    USER_GROUP_SELF_REFERENCE: (): HTTPException =>
      HTTPException.BadRequest(
        t('user_group.group_self_reference'),
        'GROUP_SELF_REFERENCE',
        { encompasses: t('user_group.group_self_reference') },
      ),
    USER_GROUP_CYCLE: (): HTTPException =>
      HTTPException.BadRequest(
        t('user_group.group_cycle_detected'),
        'GROUP_CYCLE_DETECTED',
        { encompasses: t('user_group.group_cycle_detected') },
      ),
  } satisfies Record<
    Exclude<UserGroupChangeError, UserGroupReferenceError>['code'],
    () => HTTPException
  >

  return BY_CODE[error.code]()
}

/** Editing or restoring a system group. */
export function userGroupEditException(
  t: Translate,
  error: UserGroupProtectedError,
): HTTPException {
  const BY_CODE = {
    USER_GROUP_SYSTEM_PROTECTED: (): HTTPException =>
      HTTPException.Forbidden(
        t('user_group.system_group_not_editable'),
        'SYSTEM_GROUP_PROTECTED',
      ),
  } satisfies Record<UserGroupProtectedError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** Editing a group of the actor's own closure. */
export function userGroupOwnException(
  t: Translate,
  error: UserGroupOwnError,
): HTTPException {
  const BY_CODE = {
    USER_GROUP_OWN_GROUP: (): HTTPException =>
      HTTPException.Forbidden(
        t('user_group.cannot_edit_own_group'),
        'CANNOT_EDIT_OWN_GROUP',
      ),
  } satisfies Record<UserGroupOwnError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** No group with the id, live or in the trash. */
export function userGroupNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('common.group_not_found'),
    'USER_GROUP_NOT_FOUND',
  )
}

/** Lifecycle state, not existence: the group is there, already trashed. */
export function userGroupTrashException(
  t: Translate,
  error: UserGroupTrashError,
): HTTPException {
  const BY_CODE = {
    USER_GROUP_ALREADY_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('user_group.already_trashed'),
        'USER_GROUP_ALREADY_ARCHIVED',
      ),
  } satisfies Record<UserGroupTrashError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** Lifecycle state, not existence: the group is there, out of the trash. */
export function userGroupNotTrashedException(
  t: Translate,
  error: UserGroupNotTrashedError,
): HTTPException {
  const BY_CODE = {
    USER_GROUP_NOT_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('user_group.not_trashed'),
        'USER_GROUP_NOT_ARCHIVED',
      ),
  } satisfies Record<UserGroupNotTrashedError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** Sending to the trash or deleting a group. */
export function userGroupRemoveException(
  t: Translate,
  error: UserGroupRemoveError,
): HTTPException {
  const BY_CODE = {
    USER_GROUP_SYSTEM_PROTECTED: (): HTTPException =>
      HTTPException.Forbidden(
        t('user_group.system_group_not_deletable'),
        'SYSTEM_GROUP_PROTECTED',
      ),
    USER_GROUP_HAS_MEMBERS: (): HTTPException =>
      HTTPException.Conflict(
        t('user_group.group_has_users'),
        'GROUP_HAS_USERS',
      ),
  } satisfies Record<UserGroupRemoveError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** The actor grants a permission (or inherits a group) they do not hold. */
export function userGroupUnheldGrantException(t: Translate): HTTPException {
  return HTTPException.Forbidden(
    t('common.cannot_grant_unheld_permission'),
    'CANNOT_GRANT_UNHELD_PERMISSION',
    { permissions: t('common.cannot_grant_unheld_permission') },
  )
}
