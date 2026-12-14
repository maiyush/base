/**
 * What a stored file refuses, as domain facts: no HTTP status, no screen
 * text. Each transition returns only its own facts (`domain.md` §2).
 */
export type StorageCompleteError = {
  readonly code: 'STORAGE_UPLOAD_NOT_PENDING'
}

/** The file type is off the operator's list (`FILE_UPLOAD_ACCEPTED`). */
export type StorageExtensionError = {
  readonly code: 'STORAGE_EXTENSION_NOT_ALLOWED'
  readonly extension: string
  readonly accepted: ReadonlyArray<string>
}

/** The file is over the upload cap, in bytes. */
export type StorageSizeError = {
  readonly code: 'STORAGE_TOO_LARGE'
  readonly maxSize: number
}

export type StorageError =
  StorageCompleteError | StorageExtensionError | StorageSizeError
