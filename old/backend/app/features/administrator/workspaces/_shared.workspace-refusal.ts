import type { Translate } from '#core/i18n'
import type {
  WorkspaceArchiveError,
  WorkspaceNotTrashedError,
  WorkspacePurgeError,
  WorkspaceSlugError,
} from '#domain/workspace/workspace.errors'
import HTTPException from '#exceptions/http.exception'
import type { WorkspaceCloneError } from '#services/workspace-clone/workspace-clone.service'

/**
 * The workspace facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */

/** No workspace with the id (in the plane the action reads). */
export function workspaceNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('common.workspace_not_found'),
    'WORKSPACE_NOT_FOUND',
  )
}

/** The slug of a new workspace, as the creation answers it. */
export function workspaceCreateSlugException(
  t: Translate,
  error: WorkspaceSlugError,
): HTTPException {
  const BY_CODE = {
    // "Already in use" for a workspace the operator has just deleted is
    // cryptic: the message says why the identifier is still taken.
    WORKSPACE_SLUG_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('workspace.slug_of_deleted'),
        'WORKSPACE_SLUG_TRASHED',
        { slug: t('workspace.field_error_slug_of_deleted') },
      ),
    WORKSPACE_SLUG_TAKEN: (): HTTPException =>
      HTTPException.Conflict(
        t('workspace.already_exists'),
        'WORKSPACE_ALREADY_EXISTS',
        { slug: t('workspace.field_error_slug_in_use') },
      ),
  } satisfies Record<WorkspaceSlugError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** The slug of an imported workspace, as the import answers it. */
export function workspaceImportSlugException(
  t: Translate,
  error: WorkspaceSlugError,
): HTTPException {
  const BY_CODE = {
    WORKSPACE_SLUG_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('workspace.slug_of_archived'),
        'WORKSPACE_SLUG_TRASHED',
        { slug: t('workspace.field_error_slug_of_archived') },
      ),
    WORKSPACE_SLUG_TAKEN: (): HTTPException =>
      HTTPException.Conflict(
        t('workspace.already_exists'),
        'WORKSPACE_ALREADY_EXISTS',
        { slug: t('workspace.field_error_slug_in_use') },
      ),
  } satisfies Record<WorkspaceSlugError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function workspaceArchiveException(
  t: Translate,
  error: WorkspaceArchiveError,
): HTTPException {
  const BY_CODE = {
    WORKSPACE_ALREADY_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('workspace.already_archived'),
        'WORKSPACE_ALREADY_ARCHIVED',
      ),
    WORKSPACE_IS_DEFAULT: (): HTTPException =>
      HTTPException.Conflict(t('workspace.is_default'), 'WORKSPACE_IS_DEFAULT'),
  } satisfies Record<WorkspaceArchiveError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** Lifecycle state, not existence: the workspace is there, not archived. */
export function workspaceRestoreException(
  t: Translate,
  error: WorkspaceNotTrashedError,
): HTTPException {
  const BY_CODE = {
    WORKSPACE_NOT_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('workspace.not_archived'),
        'WORKSPACE_NOT_ARCHIVED',
      ),
  } satisfies Record<WorkspaceNotTrashedError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function workspacePurgeException(
  t: Translate,
  error: WorkspacePurgeError,
): HTTPException {
  const BY_CODE = {
    WORKSPACE_NOT_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('workspace.not_trashed'),
        'WORKSPACE_NOT_ARCHIVED',
      ),
    WORKSPACE_IS_DEFAULT: (): HTTPException =>
      HTTPException.Conflict(t('workspace.is_default'), 'WORKSPACE_IS_DEFAULT'),
  } satisfies Record<WorkspacePurgeError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/**
 * The package tool's refusal (export, import or inspection of a package),
 * answered as the tool gave it: it knows the status and `code` of what it
 * refused.
 */
export function workspacePackageException(
  error: WorkspaceCloneError,
): HTTPException {
  const BY_CODE = {
    WORKSPACE_PACKAGE_REFUSED: (): HTTPException => error.refusal,
  } satisfies Record<WorkspaceCloneError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}
