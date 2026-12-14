import type { Translate } from '#core/i18n'
import type {
  UserMetadataFieldAddError,
  UserMetadataFieldEditError,
  UserMetadataFieldRemoveError,
} from '#domain/user-metadata-group/user-metadata-group.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The metadata group facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */
export function metadataGroupNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('user_metadata.group_not_found'),
    'USER_METADATA_GROUP_NOT_FOUND',
  )
}

/** Another live group holds the slug. */
export function metadataGroupSlugTakenException(t: Translate): HTTPException {
  return HTTPException.Conflict(
    t('user_metadata.group_exists'),
    'USER_METADATA_GROUP_ALREADY_EXISTS',
    { name: t('user_metadata.group_exists') },
  )
}

export function metadataFieldAddException(
  t: Translate,
  error: UserMetadataFieldAddError,
): HTTPException {
  const BY_CODE = {
    USER_METADATA_FIELD_TYPE_NOT_ALLOWED: (): HTTPException =>
      HTTPException.BadRequest(
        t('user_metadata.field_type_not_allowed'),
        'INVALID_PARAMETERS',
        { type: t('user_metadata.field_type_not_allowed') },
      ),
    USER_METADATA_FIELD_SLUG_TAKEN: (): HTTPException =>
      HTTPException.Conflict(
        t('user_metadata.field_exists'),
        'USER_METADATA_FIELD_ALREADY_EXISTS',
        { name: t('user_metadata.field_exists') },
      ),
    USER_METADATA_FIELD_OPTIONS_INVALID: (): HTTPException =>
      metadataFieldOptionsException(t),
    USER_METADATA_FIELD_RULE_NOT_ALLOWED: (): HTTPException =>
      metadataFieldRuleException(t),
  } satisfies Record<UserMetadataFieldAddError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function metadataFieldEditException(
  t: Translate,
  error: UserMetadataFieldEditError,
): HTTPException {
  const BY_CODE = {
    USER_METADATA_FIELD_NOT_FOUND: (): HTTPException =>
      metadataFieldNotFoundException(t),
    USER_METADATA_FIELD_OPTIONS_INVALID: (): HTTPException =>
      metadataFieldOptionsException(t),
    USER_METADATA_FIELD_RULE_NOT_ALLOWED: (): HTTPException =>
      metadataFieldRuleException(t),
  } satisfies Record<UserMetadataFieldEditError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function metadataFieldRemoveException(
  t: Translate,
  error: UserMetadataFieldRemoveError,
): HTTPException {
  const BY_CODE = {
    USER_METADATA_FIELD_NOT_FOUND: (): HTTPException =>
      metadataFieldNotFoundException(t),
  } satisfies Record<UserMetadataFieldRemoveError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

function metadataFieldNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('user_metadata.field_not_found'),
    'USER_METADATA_FIELD_NOT_FOUND',
  )
}

function metadataFieldOptionsException(t: Translate): HTTPException {
  return HTTPException.BadRequest(
    t('user_metadata.field_options_invalid'),
    'INVALID_PARAMETERS',
    { dropdown: t('user_metadata.field_options_invalid') },
  )
}

/** A rule that counts rows of a table has no table to count in here. */
function metadataFieldRuleException(t: Translate): HTTPException {
  return HTTPException.UnprocessableEntity(
    t('user_metadata.field_rule_not_allowed'),
    'INVALID_FIELD_VALIDATION',
    { validations: t('user_metadata.field_rule_not_allowed_detail') },
  )
}
