/**
 * What a row of a data table refuses, as domain facts: no HTTP status, no
 * screen text. Each transition returns only its own facts, so each action
 * translates (and documents) only what it can answer (`domain.md` §2).
 */
export type RowTrashError = { readonly code: 'ROW_ALREADY_TRASHED' }

export type RowRestoreError = { readonly code: 'ROW_NOT_TRASHED' }

/** A row is deleted for good only from the trash (a draft is the exception). */
export type RowDeleteError = { readonly code: 'ROW_NOT_TRASHED' }

export type RowError = RowTrashError | RowRestoreError | RowDeleteError
