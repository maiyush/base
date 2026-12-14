import type { Message, Translate } from '#core/i18n'
import type {
  FieldCategoryAddError,
  FieldCategoryCopyError,
  FieldCategoryEditError,
  FieldCategoryPermissionsError,
  FieldCategoryRemoveError,
  FieldCustomOptionError,
  FieldGroupPlacementError,
  FieldLockedError,
  FieldNativeError,
  FieldOptionAddError,
  FieldPurgeError,
  FieldRelationshipTargetError,
  FieldRestoreError,
  FieldSlugError,
  FieldTrashError,
} from '#domain/field/field.errors'
import HTTPException from '#exceptions/http.exception'
import type { FieldDataRefusal } from '#services/field-data-check/field-data-check.service'

/**
 * The facts of the `Field` entity (`#domain/field/field.errors`) as HTTP
 * answers. The entity returns only the fact; the literal lives here, and the
 * `openapi:generate` follows each use-case down to the function it calls. One
 * function per question, so a route does not document another one's refusal.
 */

/**
 * The field the route names is not there, or is a field of another table (or
 * group). `FIELD_NOT_FOUND`, and not 403: telling the two apart would confirm
 * that the other one's field exists.
 */
export function fieldNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(t('common.field_not_found'), 'FIELD_NOT_FOUND')
}

export function fieldTrashException(
  t: Translate,
  error: FieldTrashError,
): HTTPException {
  const BY_CODE = {
    FIELD_NATIVE: (): HTTPException =>
      HTTPException.Forbidden(
        t('field.native_field_cannot_be_trashed'),
        'NATIVE_FIELD_CANNOT_BE_TRASHED',
      ),
    FIELD_LOCKED: (): HTTPException =>
      HTTPException.Forbidden(t('field.locked_trash'), 'FIELD_LOCKED'),
    FIELD_ALREADY_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('field.already_trashed'),
        'FIELD_ALREADY_ARCHIVED',
      ),
  } satisfies Record<FieldTrashError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function fieldRestoreException(
  t: Translate,
  error: FieldRestoreError,
): HTTPException {
  const BY_CODE = {
    FIELD_NOT_TRASHED: (): HTTPException =>
      HTTPException.Conflict(t('field.not_trashed'), 'FIELD_NOT_ARCHIVED'),
  } satisfies Record<FieldRestoreError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** The permanent delete, the same for the root field and the group one. */
export function fieldPurgeException(
  t: Translate,
  error: FieldPurgeError,
): HTTPException {
  const BY_CODE = {
    FIELD_NOT_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('field.not_trashed_for_delete'),
        'FIELD_NOT_ARCHIVED',
      ),
    FIELD_NATIVE: (): HTTPException =>
      HTTPException.Forbidden(
        t('field.native_field_cannot_be_deleted'),
        'NATIVE_FIELD_CANNOT_BE_DELETED',
      ),
    FIELD_LOCKED: (): HTTPException =>
      HTTPException.Forbidden(t('field.locked_delete'), 'FIELD_LOCKED'),
  } satisfies Record<FieldPurgeError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** The edit of a native field that would send it to the trash. */
export function fieldNativeEditException(
  t: Translate,
  error: FieldNativeError,
): HTTPException {
  const BY_CODE = {
    FIELD_NATIVE: (): HTTPException =>
      HTTPException.Forbidden(
        t('field.native_field_cannot_be_trashed'),
        'NATIVE_FIELD_CANNOT_BE_TRASHED',
      ),
  } satisfies Record<FieldNativeError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** The edit of a locked field beyond visibility and widths. */
export function fieldLockedEditException(
  t: Translate,
  error: FieldLockedError,
): HTTPException {
  const BY_CODE = {
    FIELD_LOCKED: (): HTTPException =>
      HTTPException.Forbidden(t('field.locked_update'), 'FIELD_LOCKED'),
  } satisfies Record<FieldLockedError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function fieldCategoryAddException(
  t: Translate,
  error: FieldCategoryAddError,
): HTTPException {
  const BY_CODE = {
    FIELD_NOT_CATEGORY: (): HTTPException =>
      HTTPException.BadRequest(t('field.not_category'), 'INVALID_FIELD_TYPE'),
    FIELD_LOCKED: (): HTTPException =>
      HTTPException.Forbidden(t('field.locked_category'), 'FIELD_LOCKED'),
    CATEGORY_LABEL_TAKEN: (): HTTPException =>
      HTTPException.Conflict(
        t('field.category_already_exists'),
        'CATEGORY_ALREADY_EXISTS',
        { label: t('field.category_already_exists') },
      ),
    CATEGORY_PARENT_NOT_FOUND: (): HTTPException =>
      HTTPException.NotFound(
        t('field.parent_category_not_found'),
        'PARENT_CATEGORY_NOT_FOUND',
      ),
  } satisfies Record<FieldCategoryAddError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function fieldCategoryRemoveException(
  t: Translate,
  error: FieldCategoryRemoveError,
): HTTPException {
  const BY_CODE = {
    FIELD_NOT_CATEGORY: (): HTTPException =>
      HTTPException.BadRequest(t('field.not_category'), 'INVALID_FIELD_TYPE'),
    CATEGORY_NOT_FOUND: (): HTTPException =>
      HTTPException.NotFound(
        t('field.category_not_found'),
        'CATEGORY_NOT_FOUND',
      ),
  } satisfies Record<FieldCategoryRemoveError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** Rename and move of a node (a folder of the FILES style). */
export function fieldCategoryEditException(
  t: Translate,
  error: FieldCategoryEditError,
): HTTPException {
  const BY_CODE = {
    FIELD_NOT_CATEGORY: (): HTTPException =>
      HTTPException.BadRequest(t('field.not_category'), 'INVALID_FIELD_TYPE'),
    FIELD_LOCKED: (): HTTPException =>
      HTTPException.Forbidden(
        t('field.locked_category_change'),
        'FIELD_LOCKED',
      ),
    CATEGORY_NOT_FOUND: (): HTTPException =>
      HTTPException.NotFound(
        t('field.category_not_found'),
        'CATEGORY_NOT_FOUND',
      ),
    CATEGORY_PARENT_NOT_FOUND: (): HTTPException =>
      HTTPException.NotFound(
        t('field.parent_category_not_found'),
        'PARENT_CATEGORY_NOT_FOUND',
      ),
    CATEGORY_MOVE_INTO_ITSELF: (): HTTPException =>
      HTTPException.BadRequest(
        t('field.category_move_into_itself'),
        'CATEGORY_MOVE_INTO_ITSELF',
      ),
    CATEGORY_LABEL_TAKEN: (): HTTPException =>
      HTTPException.Conflict(
        t('field.category_already_exists'),
        'CATEGORY_ALREADY_EXISTS',
        { label: t('field.category_already_exists') },
      ),
  } satisfies Record<FieldCategoryEditError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** The permissions of a node (a folder of the FILES style). */
export function fieldCategoryPermissionsException(
  t: Translate,
  error: FieldCategoryPermissionsError,
): HTTPException {
  const BY_CODE = {
    FIELD_NOT_CATEGORY: (): HTTPException =>
      HTTPException.BadRequest(t('field.not_category'), 'INVALID_FIELD_TYPE'),
    CATEGORY_NOT_FOUND: (): HTTPException =>
      HTTPException.NotFound(
        t('field.category_not_found'),
        'CATEGORY_NOT_FOUND',
      ),
  } satisfies Record<FieldCategoryPermissionsError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** Copy and paste of a node (a folder of the FILES style). */
export function fieldCategoryCopyException(
  t: Translate,
  error: FieldCategoryCopyError,
): HTTPException {
  const BY_CODE = {
    FIELD_NOT_CATEGORY: (): HTTPException =>
      HTTPException.BadRequest(t('field.not_category'), 'INVALID_FIELD_TYPE'),
    FIELD_LOCKED: (): HTTPException =>
      HTTPException.Forbidden(t('field.locked_category'), 'FIELD_LOCKED'),
    CATEGORY_NOT_FOUND: (): HTTPException =>
      HTTPException.NotFound(
        t('field.category_not_found'),
        'CATEGORY_NOT_FOUND',
      ),
    CATEGORY_PARENT_NOT_FOUND: (): HTTPException =>
      HTTPException.NotFound(
        t('field.parent_category_not_found'),
        'PARENT_CATEGORY_NOT_FOUND',
      ),
  } satisfies Record<FieldCategoryCopyError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** Who fills a record asks for a new option on a field that does not take one. */
export function fieldCustomOptionException(
  t: Translate,
  error: FieldCustomOptionError,
): HTTPException {
  const BY_CODE = {
    FIELD_NOT_DROPDOWN: (): HTTPException =>
      HTTPException.BadRequest(t('field.not_dropdown'), 'INVALID_FIELD_TYPE'),
    FIELD_LOCKED: (): HTTPException =>
      HTTPException.Forbidden(t('field.locked_option'), 'FIELD_LOCKED'),
    CUSTOM_OPTIONS_DISABLED: (): HTTPException =>
      HTTPException.Forbidden(
        t('field.custom_dropdown_options_disabled'),
        'CUSTOM_DROPDOWN_OPTIONS_DISABLED',
      ),
  } satisfies Record<FieldCustomOptionError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function fieldOptionAddException(
  t: Translate,
  error: FieldOptionAddError,
): HTTPException {
  const BY_CODE = {
    OPTION_ID_TAKEN: (): HTTPException =>
      HTTPException.Conflict(
        t('field.dropdown_option_already_exists'),
        'DROPDOWN_OPTION_ALREADY_EXISTS',
        { id: t('field.field_error_option_id_taken') },
      ),
    OPTION_LABEL_TAKEN: (): HTTPException =>
      HTTPException.Conflict(
        t('field.dropdown_option_already_exists'),
        'DROPDOWN_OPTION_ALREADY_EXISTS',
        { label: t('field.dropdown_option_already_exists') },
      ),
  } satisfies Record<FieldOptionAddError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** `FieldDataCheckService.assertFits`: the 409 pointing at the field. */
export function fieldDataException(
  t: Translate,
  refusal: FieldDataRefusal,
): HTTPException {
  let message: Message = 'field.data_incompatible'
  if (refusal.code === 'SECRET_STORED') {
    message = 'field.data_password_stored'
    return HTTPException.Conflict(t(message), 'FIELD_PASSWORD_HAS_VALUES', {
      [refusal.slug]: t(message),
    })
  }
  if (refusal.code === 'UNIQUE_CONFLICT') {
    message = 'field.data_unique_conflict'
    return HTTPException.Conflict(t(message), 'FIELD_UNIQUE_CONFLICT', {
      [refusal.slug]: t(message),
    })
  }
  return HTTPException.Conflict(t(message), 'FIELD_TYPE_CHANGE_INCOMPATIBLE', {
    [refusal.slug]: t(message),
  })
}

/** The table already has an active field with the slug. */
function fieldSlugTakenConflict(t: Translate): HTTPException {
  return HTTPException.Conflict(
    t('field.already_exists'),
    'FIELD_ALREADY_EXIST',
    { slug: t('field.already_exists') },
  )
}

/** The group already has a field with the slug. */
function groupFieldSlugTakenConflict(t: Translate): HTTPException {
  return HTTPException.Conflict(
    t('field.already_exists_in_group'),
    'FIELD_ALREADY_EXIST',
    { slug: t('field.already_exists_in_group') },
  )
}

/** The slug of a table field, new or edited: an active field or one in the trash holds it. */
export function fieldSlugException(
  t: Translate,
  error: FieldSlugError,
): HTTPException {
  const BY_CODE = {
    FIELD_SLUG_TAKEN: (): HTTPException => fieldSlugTakenConflict(t),
    FIELD_SLUG_IN_TRASH: (): HTTPException =>
      HTTPException.Conflict(t('field.slug_in_trash'), 'FIELD_SLUG_IN_TRASH', {
        slug: t('field.field_error_slug_in_trash'),
      }),
    FIELD_SLUG_RESERVED: (): HTTPException => fieldSlugReservedException(t),
  } satisfies Record<FieldSlugError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/**
 * The slug of a group field, new or edited: the group answers the same conflict whether
 * the holder is active or in the trash.
 */
export function groupFieldSlugException(
  t: Translate,
  error: FieldSlugError,
): HTTPException {
  const BY_CODE = {
    FIELD_SLUG_TAKEN: (): HTTPException => groupFieldSlugTakenConflict(t),
    FIELD_SLUG_IN_TRASH: (): HTTPException => groupFieldSlugTakenConflict(t),
    FIELD_SLUG_RESERVED: (): HTTPException => fieldSlugReservedException(t),
  } satisfies Record<FieldSlugError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** The name is one the storage or the runtime owns (`__proto__`, `_id`, `$`, a dot). */
function fieldSlugReservedException(t: Translate): HTTPException {
  return HTTPException.UnprocessableEntity(
    t('field.slug_reserved'),
    'VALIDATION_ERROR',
    { slug: t('field.slug_reserved') },
  )
}

/** A RELATIONSHIP field points at a FIELD_GROUP structure table. */
export function fieldRelationshipTargetException(
  t: Translate,
  error: FieldRelationshipTargetError,
): HTTPException {
  const BY_CODE = {
    RELATIONSHIP_NESTED: (): HTTPException =>
      HTTPException.BadRequest(
        t('field.relationship_nested'),
        'RELATIONSHIP_NESTED',
        { relationship: t('field.field_error_relationship_target') },
      ),
  } satisfies Record<FieldRelationshipTargetError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** A RELATIONSHIP field placed inside a FIELD_GROUP. */
export function fieldGroupPlacementException(
  t: Translate,
  error: FieldGroupPlacementError,
): HTTPException {
  const BY_CODE = {
    RELATIONSHIP_IN_FIELD_GROUP: (): HTTPException =>
      HTTPException.BadRequest(
        t('field.relationship_in_field_group'),
        'RELATIONSHIP_IN_FIELD_GROUP',
        { group: t('field.field_error_relationship_top_level') },
      ),
  } satisfies Record<FieldGroupPlacementError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}
