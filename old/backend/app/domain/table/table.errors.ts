/**
 * What a table refuses, as domain facts: no HTTP status, no screen text.
 * Each transition returns only its own facts, so each action translates (and
 * documents) only what it can answer (`domain.md` §2).
 */

/** Only the current owner or a privileged actor hands the table over. */
export type TableAccessError = {
  readonly code: 'TABLE_OWNER_CHANGE_FORBIDDEN'
}

/** The slug names the data collection: another table holds it (trash included). */
export type TableRenameError = { readonly code: 'TABLE_SLUG_TAKEN' }

export type TableTrashError = { readonly code: 'TABLE_ALREADY_TRASHED' }

export type TableRestoreError =
  | { readonly code: 'TABLE_NOT_TRASHED' }
  | { readonly code: 'TABLE_SLUG_ACTIVE' }

/** A permanent delete starts from the trash. */
export type TablePurgeError = { readonly code: 'TABLE_NOT_IN_TRASH' }

/**
 * The table the route names, or the group inside it, is not there. Not an HTTP
 * response: the use-case translates it (`#features/_shared.table-refusal`).
 */
export type TableLookupError =
  { readonly code: 'TABLE_NOT_FOUND' } | { readonly code: 'GROUP_NOT_FOUND' }

export type TableError =
  | TableAccessError
  | TableRenameError
  | TableTrashError
  | TableRestoreError
  | TablePurgeError
