import type { Translate } from '#core/i18n'
import type {
  RowDeleteError,
  RowRestoreError,
  RowTrashError,
} from '#domain/row/row.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The row facts as HTTP answers (`domain.md` §2). One function per question,
 * so a route documents only the refusals it can give: the `openapi:generate`
 * follows each call down to the function.
 */
export function rowTrashException(
  t: Translate,
  error: RowTrashError,
): HTTPException {
  const BY_CODE = {
    ROW_ALREADY_TRASHED: (): HTTPException =>
      HTTPException.Conflict(t('row.already_trashed'), 'ROW_ALREADY_ARCHIVED'),
  } satisfies Record<RowTrashError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function rowRestoreException(
  t: Translate,
  error: RowRestoreError,
): HTTPException {
  const BY_CODE = {
    ROW_NOT_TRASHED: (): HTTPException =>
      HTTPException.Conflict(t('row.not_trashed'), 'ROW_NOT_ARCHIVED'),
  } satisfies Record<RowRestoreError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function rowDeleteException(
  t: Translate,
  error: RowDeleteError,
): HTTPException {
  const BY_CODE = {
    ROW_NOT_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('row.not_trashed_for_delete'),
        'ROW_NOT_ARCHIVED',
      ),
  } satisfies Record<RowDeleteError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** The field of the route is not a FILE of this table (file versions). */
export function fileFieldNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('row.file_field_not_found'),
    'FIELD_NOT_FOUND',
  )
}

/** A new file version must be an upload of the account itself. */
export function fileVersionStorageUnknownException(
  t: Translate,
): HTTPException {
  return HTTPException.UnprocessableEntity(
    t('row.file_version_storage_unknown'),
    'FILE_VERSION_STORAGE_UNKNOWN',
  )
}

/** The version is not one of this file. */
export function fileVersionNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('row.file_version_not_found'),
    'FILE_VERSION_NOT_FOUND',
  )
}
