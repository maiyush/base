/**
 * What a file batch refuses, as domain facts: no HTTP status, no screen text.
 * Each question returns only its own facts, so each action translates (and
 * documents) only what it can answer (`domain.md` §2).
 */
export type RowFileBatchArchiveError =
  | { readonly code: 'ARCHIVE_EXTENSION_INVALID' }
  | { readonly code: 'ARCHIVE_EMPTY_FILE' }
  | { readonly code: 'ARCHIVE_TOO_LARGE' }

export type RowFileBatchFieldError =
  | { readonly code: 'ROW_FILE_BATCH_TITLE_FIELD_INVALID' }
  | { readonly code: 'ROW_FILE_BATCH_FILE_FIELD_INVALID' }

/** The folder field is not a live CATEGORY of the table. */
export type RowFileBatchFolderError = {
  readonly code: 'ROW_FILE_BATCH_CATEGORY_FIELD_INVALID'
}

/** A required field the batch cannot fill: every row would fail on create. */
export type RowFileBatchFillError = {
  readonly code: 'ROW_FILE_BATCH_REQUIRED_FIELDS'
  readonly names: ReadonlyArray<string>
}

export type RowFileBatchEntryError =
  | { readonly code: 'ROW_FILE_BATCH_ENTRY_DUPLICATED'; readonly name: string }
  | { readonly code: 'ROW_FILE_BATCH_ENTRY_UNKNOWN'; readonly name: string }
  | { readonly code: 'ROW_FILE_BATCH_ENTRY_EMPTY'; readonly name: string }

export type RowFileBatchError =
  | RowFileBatchArchiveError
  | RowFileBatchFieldError
  | RowFileBatchFolderError
  | RowFileBatchFillError
  | RowFileBatchEntryError
