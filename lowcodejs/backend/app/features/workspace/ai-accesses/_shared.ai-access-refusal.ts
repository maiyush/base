import type { Translate } from '#core/i18n'
import type {
  AiAccessIssueError,
  AiAccessRevokeError,
} from '#domain/ai-access/ai-access.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The credential facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */
export function aiAccessIssueException(
  t: Translate,
  error: AiAccessIssueError,
): HTTPException {
  const BY_CODE = {
    // The `TableAccessMiddleware` finds the table by slug in the trash too (the
    // restore needs it); for the credential, a trashed board does not exist.
    AI_ACCESS_TABLE_TRASHED: (): HTTPException =>
      HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND'),
    AI_ACCESS_TABLE_NOT_KANBAN: (): HTTPException =>
      HTTPException.UnprocessableEntity(
        t('ai_access.table_not_kanban'),
        'AI_ACCESS_TABLE_NOT_KANBAN',
      ),
  } satisfies Record<AiAccessIssueError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/**
 * One answer for "does not exist", "belongs to another board", "belongs to
 * another person" and "was already revoked": the route does not confirm a
 * credential the caller cannot manage.
 */
export function aiAccessNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('ai_access.credential_not_found'),
    'RESOURCE_NOT_FOUND',
  )
}

/** A revocation refused by the credential answers as the missing one. */
export function aiAccessRevokeException(
  t: Translate,
  error: AiAccessRevokeError,
): HTTPException {
  const BY_CODE = {
    AI_ACCESS_ALREADY_REVOKED: (): HTTPException =>
      HTTPException.NotFound(
        t('ai_access.credential_not_found'),
        'RESOURCE_NOT_FOUND',
      ),
  } satisfies Record<AiAccessRevokeError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}
