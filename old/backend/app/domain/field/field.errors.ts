/**
 * What a field refuses, as domain facts: no HTTP status, no screen text.
 * Each transition returns only its own facts, so each action translates (and
 * documents) only what it can answer (`domain.md` §2). The translation is
 * `features/workspace/_shared.field-refusal.ts`.
 */

/** A native field never leaves the table. */
export type FieldNativeError = { readonly code: 'FIELD_NATIVE' }

/** A locked field keeps its configuration. */
export type FieldLockedError = { readonly code: 'FIELD_LOCKED' }

export type FieldTrashError =
  | FieldNativeError
  | FieldLockedError
  | { readonly code: 'FIELD_ALREADY_TRASHED' }

export type FieldRestoreError = { readonly code: 'FIELD_NOT_TRASHED' }

/** A permanent delete starts from the trash, and never of a native or locked field. */
export type FieldPurgeError =
  { readonly code: 'FIELD_NOT_TRASHED' } | FieldNativeError | FieldLockedError

/** The category tree belongs to a CATEGORY field that is not locked. */
export type FieldCategoryAddError =
  | { readonly code: 'FIELD_NOT_CATEGORY' }
  | FieldLockedError
  | { readonly code: 'CATEGORY_LABEL_TAKEN' }
  | { readonly code: 'CATEGORY_PARENT_NOT_FOUND' }

export type FieldCategoryRemoveError =
  | { readonly code: 'FIELD_NOT_CATEGORY' }
  | { readonly code: 'CATEGORY_NOT_FOUND' }

/** Rename and move: the node exists, the target parent too, and is not inside it. */
export type FieldCategoryEditError =
  | { readonly code: 'FIELD_NOT_CATEGORY' }
  | FieldLockedError
  | { readonly code: 'CATEGORY_NOT_FOUND' }
  | { readonly code: 'CATEGORY_PARENT_NOT_FOUND' }
  | { readonly code: 'CATEGORY_MOVE_INTO_ITSELF' }
  | { readonly code: 'CATEGORY_LABEL_TAKEN' }

export type FieldCategoryPermissionsError =
  | { readonly code: 'FIELD_NOT_CATEGORY' }
  | { readonly code: 'CATEGORY_NOT_FOUND' }

export type FieldCategoryCopyError =
  | { readonly code: 'FIELD_NOT_CATEGORY' }
  | FieldLockedError
  | { readonly code: 'CATEGORY_NOT_FOUND' }
  | { readonly code: 'CATEGORY_PARENT_NOT_FOUND' }

/** Who fills a record adds an option only to a DROPDOWN that takes custom ones. */
export type FieldCustomOptionError =
  | { readonly code: 'FIELD_NOT_DROPDOWN' }
  | FieldLockedError
  | { readonly code: 'CUSTOM_OPTIONS_DISABLED' }

export type FieldOptionAddError =
  { readonly code: 'OPTION_ID_TAKEN' } | { readonly code: 'OPTION_LABEL_TAKEN' }

/** A field's slug, new or edited: held by an active sibling, or by one in the trash. */
export type FieldSlugError =
  | { readonly code: 'FIELD_SLUG_TAKEN' }
  | { readonly code: 'FIELD_SLUG_IN_TRASH' }
  /** A name the storage or the runtime owns: `__proto__`, `_id`, a `$` prefix, a dot. */
  | { readonly code: 'FIELD_SLUG_RESERVED' }

/** A RELATIONSHIP field points at a FIELD_GROUP structure table. */
export type FieldRelationshipTargetError = {
  readonly code: 'RELATIONSHIP_NESTED'
}

/** A RELATIONSHIP field placed inside a FIELD_GROUP. */
export type FieldGroupPlacementError = {
  readonly code: 'RELATIONSHIP_IN_FIELD_GROUP'
}

export type FieldError =
  | FieldSlugError
  | FieldRelationshipTargetError
  | FieldGroupPlacementError
  | FieldTrashError
  | FieldRestoreError
  | FieldPurgeError
  | FieldCategoryAddError
  | FieldCategoryRemoveError
  | FieldCategoryEditError
  | FieldCategoryCopyError
  | FieldCategoryPermissionsError
  | FieldCustomOptionError
  | FieldOptionAddError
