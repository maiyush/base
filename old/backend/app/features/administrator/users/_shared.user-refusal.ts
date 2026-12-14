import type { Translate } from '#core/i18n'
import type {
  UserDeactivateSelfError,
  UserDeleteSelfError,
  UserGroupError,
  UserRestoreError,
  UserTrashError,
  UserTrashSelfError,
} from '#domain/user/user.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The account facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */

/** The account is not there (or not in this plane): never which one. */
export function userNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(t('common.user_not_found'), 'USER_NOT_FOUND')
}

/** A group named in the body is missing or in the trash. */
export function userGroupNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('common.group_not_found'),
    'GROUP_NOT_FOUND',
    {
      group: t('common.group_not_found'),
    },
  )
}

/** Only the MASTER gives a group that reaches MASTER or ADMINISTRATOR. */
export function userPrivilegedGroupException(t: Translate): HTTPException {
  return HTTPException.Forbidden(
    t('user.cannot_assign_privileged_group'),
    'CANNOT_ASSIGN_PRIVILEGED_GROUP',
  )
}

/** The account would hold a capability the actor does not. */
export function userUnheldGrantException(t: Translate): HTTPException {
  return HTTPException.Forbidden(
    t('common.cannot_grant_unheld_permission'),
    'CANNOT_GRANT_UNHELD_PERMISSION',
    { group: t('common.cannot_grant_unheld_permission') },
  )
}

/** Trashing or deleting the account reaches every workspace, not only this. */
export function userRemovalInstallationOnlyException(
  t: Translate,
): HTTPException {
  return HTTPException.Forbidden(
    t('user.account_removal_installation_only'),
    'ACCOUNT_REMOVAL_INSTALLATION_ONLY',
  )
}

export function userGroupException(
  t: Translate,
  error: UserGroupError,
): HTTPException {
  const BY_CODE = {
    USER_GROUP_NOT_INFORMED: (): HTTPException =>
      HTTPException.BadRequest(
        t('user.group_not_informed'),
        'GROUP_NOT_INFORMED',
        {
          group: t('user.group_not_informed'),
        },
      ),
  } satisfies Record<UserGroupError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function userDeactivateSelfException(
  t: Translate,
  error: UserDeactivateSelfError,
): HTTPException {
  const BY_CODE = {
    USER_CANNOT_DEACTIVATE_SELF: (): HTTPException =>
      HTTPException.Conflict(
        t('user.cannot_deactivate_self'),
        'CANNOT_DEACTIVATE_SELF',
      ),
  } satisfies Record<UserDeactivateSelfError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function userTrashSelfException(
  t: Translate,
  error: UserTrashSelfError,
): HTTPException {
  const BY_CODE = {
    USER_CANNOT_TRASH_SELF: (): HTTPException =>
      HTTPException.Conflict(t('user.cannot_trash_self'), 'CANNOT_TRASH_SELF'),
  } satisfies Record<UserTrashSelfError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function userDeleteSelfException(
  t: Translate,
  error: UserDeleteSelfError,
): HTTPException {
  const BY_CODE = {
    USER_CANNOT_DELETE_SELF: (): HTTPException =>
      HTTPException.Conflict(
        t('user.cannot_delete_self'),
        'CANNOT_DELETE_SELF',
      ),
  } satisfies Record<UserDeleteSelfError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function userTrashException(
  t: Translate,
  error: UserTrashError,
): HTTPException {
  const BY_CODE = {
    USER_ALREADY_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('user.already_trashed'),
        'USER_ALREADY_ARCHIVED',
      ),
  } satisfies Record<UserTrashError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function userRestoreException(
  t: Translate,
  error: UserRestoreError,
): HTTPException {
  const BY_CODE = {
    // Lifecycle state, not existence: the account is there, out of the
    // trash (`backend.md` §7).
    USER_NOT_TRASHED: (): HTTPException =>
      HTTPException.Conflict(t('user.not_trashed'), 'USER_NOT_ARCHIVED'),
  } satisfies Record<UserRestoreError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}
