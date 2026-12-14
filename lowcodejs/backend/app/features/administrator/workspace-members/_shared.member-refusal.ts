import type { Translate } from '#core/i18n'
import type { WorkspaceMemberInviteError } from '#domain/workspace-member/workspace-member.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The membership facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give.
 */
export function memberInviteException(
  t: Translate,
  error: WorkspaceMemberInviteError,
): HTTPException {
  const BY_CODE = {
    WORKSPACE_MEMBER_EXISTS: (): HTTPException =>
      HTTPException.Conflict(
        t('workspace.member_exists'),
        'WORKSPACE_MEMBER_EXISTS',
      ),
  } satisfies Record<WorkspaceMemberInviteError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** The account has no live membership in the workspace. */
export function memberNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('workspace.member_not_found'),
    'WORKSPACE_MEMBER_NOT_FOUND',
  )
}

/**
 * A group named in the body is not of **this** workspace: granting one of
 * another client would break the isolation.
 */
export function memberGroupMismatchException(t: Translate): HTTPException {
  return HTTPException.BadRequest(
    t('workspace.group_mismatch'),
    'WORKSPACE_GROUP_MISMATCH',
    { groups: t('workspace.field_error_groups_of_workspace') },
  )
}

/** The actor grants a capability of the workspace they do not hold. */
export function memberUnheldGrantException(t: Translate): HTTPException {
  return HTTPException.Forbidden(
    t('common.cannot_grant_unheld_permission'),
    'CANNOT_GRANT_UNHELD_PERMISSION',
    { groups: t('common.cannot_grant_unheld_permission') },
  )
}
