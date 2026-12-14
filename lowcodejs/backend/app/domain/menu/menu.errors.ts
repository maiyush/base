/**
 * What a menu item refuses, as domain facts: no HTTP status, no screen text.
 * Each transition returns only its own facts, so each action translates (and
 * documents) only what it can answer (`domain.md` §2).
 */
export type MenuInitialError = {
  readonly code: 'MENU_SEPARATOR_CANNOT_BE_INITIAL'
}

export type MenuTypeError = { readonly code: 'MENU_SEPARATOR_HAS_CHILDREN' }

export type MenuParentError =
  | { readonly code: 'MENU_SELF_PARENT' }
  | { readonly code: 'MENU_CIRCULAR_PARENT' }

export type MenuTrashError = { readonly code: 'MENU_ALREADY_TRASHED' }

export type MenuDeleteError =
  | { readonly code: 'MENU_NOT_TRASHED' }
  | { readonly code: 'MENU_HAS_ACTIVE_CHILDREN' }

export type MenuRestoreError =
  | { readonly code: 'MENU_NOT_TRASHED' }
  | { readonly code: 'MENU_SLUG_TAKEN' }
  | { readonly code: 'MENU_PARENT_TRASHED' }

export type MenuError =
  | MenuInitialError
  | MenuTypeError
  | MenuParentError
  | MenuTrashError
  | MenuDeleteError
  | MenuRestoreError
