import { ROW_FILE_BATCH_MAX_FILES } from '@lowcodejs/shared'
import type { ArchiveOpenRefusal } from '@lowcodejs/shared'

import type { Translate } from '#core/i18n'
import type {
  RowFileBatchArchiveError,
  RowFileBatchEntryError,
  RowFileBatchFieldError,
  RowFileBatchFolderError,
  RowFileBatchFillError,
} from '#domain/row-file-batch/row-file-batch.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The file-batch facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */
export function fileBatchArchiveException(
  t: Translate,
  error: RowFileBatchArchiveError,
): HTTPException {
  const BY_CODE = {
    ARCHIVE_EXTENSION_INVALID: (): HTTPException =>
      HTTPException.BadRequest(
        t('row.archive_extension_invalid'),
        'ARCHIVE_EXTENSION_INVALID',
      ),
    ARCHIVE_EMPTY_FILE: (): HTTPException =>
      HTTPException.BadRequest(
        t('row.archive_empty_file'),
        'ARCHIVE_EMPTY_FILE',
      ),
    ARCHIVE_TOO_LARGE: (): HTTPException =>
      HTTPException.PayloadTooLarge(
        t('row.archive_too_large'),
        'ARCHIVE_TOO_LARGE',
      ),
  } satisfies Record<RowFileBatchArchiveError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function fileBatchFieldException(
  t: Translate,
  error: RowFileBatchFieldError,
): HTTPException {
  const BY_CODE = {
    ROW_FILE_BATCH_TITLE_FIELD_INVALID: (): HTTPException =>
      HTTPException.UnprocessableEntity(
        t('row.file_batch_title_field_invalid'),
        'ROW_FILE_BATCH_TITLE_FIELD_INVALID',
      ),
    ROW_FILE_BATCH_FILE_FIELD_INVALID: (): HTTPException =>
      HTTPException.UnprocessableEntity(
        t('row.file_batch_file_field_invalid'),
        'ROW_FILE_BATCH_FILE_FIELD_INVALID',
      ),
  } satisfies Record<RowFileBatchFieldError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function fileBatchFolderException(
  t: Translate,
  error: RowFileBatchFolderError,
): HTTPException {
  return HTTPException.UnprocessableEntity(
    t('row.file_batch_category_field_invalid'),
    error.code,
  )
}

export function fileBatchFillException(
  t: Translate,
  error: RowFileBatchFillError,
): HTTPException {
  return HTTPException.UnprocessableEntity(
    t({
      key: 'row.file_batch_required_fields',
      params: { value: error.names.join(', ') },
    }),
    'ROW_FILE_BATCH_REQUIRED_FIELDS',
  )
}

export function fileBatchEntryException(
  t: Translate,
  error: RowFileBatchEntryError,
): HTTPException {
  const params = { name: error.name }
  const BY_CODE = {
    ROW_FILE_BATCH_ENTRY_DUPLICATED: (): HTTPException =>
      HTTPException.UnprocessableEntity(
        t({ key: 'row.file_batch_entry_duplicated', params }),
        'ROW_FILE_BATCH_ENTRY_DUPLICATED',
      ),
    ROW_FILE_BATCH_ENTRY_UNKNOWN: (): HTTPException =>
      HTTPException.UnprocessableEntity(
        t({ key: 'row.file_batch_entry_unknown', params }),
        'ROW_FILE_BATCH_ENTRY_UNKNOWN',
      ),
    ROW_FILE_BATCH_ENTRY_EMPTY: (): HTTPException =>
      HTTPException.UnprocessableEntity(
        t({ key: 'row.file_batch_entry_empty', params }),
        'ROW_FILE_BATCH_ENTRY_EMPTY',
      ),
  } satisfies Record<RowFileBatchEntryError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/**
 * The file batch `.zip` that does not open, as the `archive` route's response.
 * The batch worker publishes the same `code` and the same key as a job fact.
 */
export function archiveOpenException(
  t: Translate,
  refusal: ArchiveOpenRefusal,
): HTTPException {
  if (refusal.code === 'ARCHIVE_EMPTY') {
    return HTTPException.BadRequest(t('http.archive_empty'), 'ARCHIVE_EMPTY')
  }
  if (refusal.code === 'ARCHIVE_TOO_MANY_FILES') {
    return HTTPException.BadRequest(
      t({
        key: 'http.archive_too_many_files',
        params: {
          count: String(refusal.count),
          rowFileBatchMaxFiles: String(ROW_FILE_BATCH_MAX_FILES),
        },
      }),
      'ARCHIVE_TOO_MANY_FILES',
    )
  }
  return HTTPException.BadRequest(t('http.archive_invalid'), 'ARCHIVE_INVALID')
}

/** The `Idempotency-Key` header is not a plain token (`RowFileBatch.isIdempotencyKey`). */
export function idempotencyKeyInvalidException(t: Translate): HTTPException {
  return HTTPException.UnprocessableEntity(
    t('row.idempotency_key_invalid'),
    'IDEMPOTENCY_KEY_INVALID',
  )
}

/** The request that holds this key is still enqueueing; the client retries. */
export function idempotencyKeyInProgressException(t: Translate): HTTPException {
  return HTTPException.Conflict(
    t('row.idempotency_key_in_progress'),
    'IDEMPOTENCY_KEY_IN_PROGRESS',
  )
}
