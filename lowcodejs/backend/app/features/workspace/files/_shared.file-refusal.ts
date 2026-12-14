import type { Translate } from '#core/i18n'
import type {
  StorageCompleteError,
  StorageExtensionError,
  StorageSizeError,
} from '#domain/storage/storage.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The stored-file facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */
export function storageCompleteException(
  t: Translate,
  error: StorageCompleteError,
): HTTPException {
  const BY_CODE = {
    // Only an open upload completes: for the client, one that is no longer
    // open is one it does not have.
    STORAGE_UPLOAD_NOT_PENDING: (): HTTPException =>
      HTTPException.NotFound(
        t('storage.file_upload_not_found'),
        'FILE_UPLOAD_NOT_FOUND',
      ),
  } satisfies Record<StorageCompleteError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function storageExtensionException(
  t: Translate,
  error: StorageExtensionError,
): HTTPException {
  return HTTPException.UnprocessableEntity(
    t({
      key: 'storage.file_extension_not_allowed',
      params: { extension: error.extension, value: error.accepted.join(', ') },
    }),
    'FILE_EXTENSION_NOT_ALLOWED',
  )
}

/**
 * The size the client declares when opening the upload: 422, not 413, since
 * this request's body is small; what exceeds the cap is the declared size, a
 * validation rule (`backend.md` §5.4).
 */
export function storageDeclaredSizeException(
  t: Translate,
  error: StorageSizeError,
): HTTPException {
  const value = String(Math.round(error.maxSize / (1024 * 1024)))
  return HTTPException.UnprocessableEntity(
    t({ key: 'storage.file_too_large', params: { value } }),
    'FILE_TOO_LARGE',
  )
}

/** The size the destination reports on complete: the bytes are there, 413. */
export function storageReportedSizeException(
  t: Translate,
  error: StorageSizeError,
): HTTPException {
  const value = String(Math.round(error.maxSize / (1024 * 1024)))
  return HTTPException.PayloadTooLarge(
    t({ key: 'storage.file_too_large', params: { value } }),
    'FILE_TOO_LARGE',
  )
}
