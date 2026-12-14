import type { Translate } from '#core/i18n'
import type { RelationshipDefinitionEndpointError } from '#domain/relationship-definition/relationship-definition.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The relationship facts as HTTP answers (`domain.md` §2). One function per
 * question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */

/**
 * The definition does not exist, is in the trash, or does not touch the
 * route table: the same 404, so a definition out of scope is not revealed.
 */
export function relationshipNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('relationship.not_found'),
    'RELATIONSHIP_NOT_FOUND',
  )
}

/** A table or a field of an end is missing in the current workspace. */
export function relationshipEndpointNotFoundException(
  t: Translate,
): HTTPException {
  return HTTPException.NotFound(
    t('relationship.endpoint_not_found'),
    'RELATIONSHIP_ENDPOINT_NOT_FOUND',
  )
}

export function relationshipEndpointException(
  t: Translate,
  error: RelationshipDefinitionEndpointError,
): HTTPException {
  const BY_CODE = {
    RELATIONSHIP_ENDPOINT_MISMATCH: (): HTTPException =>
      HTTPException.BadRequest(
        t('relationship.endpoint_mismatch'),
        'RELATIONSHIP_ENDPOINT_MISMATCH',
      ),
  } satisfies Record<
    RelationshipDefinitionEndpointError['code'],
    () => HTTPException
  >

  return BY_CODE[error.code]()
}

/** The side asked for is not the end on the route table. */
export function relationshipSideMismatchException(t: Translate): HTTPException {
  return HTTPException.BadRequest(
    t('relationship.side_mismatch'),
    'RELATIONSHIP_SIDE_MISMATCH',
  )
}

/** Unlinking would leave a required side with no link (§5.6). */
export function relationshipRequiredException(t: Translate): HTTPException {
  return HTTPException.BadRequest(
    t('relationship.required'),
    'RELATIONSHIP_REQUIRED',
  )
}

/** The link is not in this relationship. */
export function relationshipLinkNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('relationship.link_not_found'),
    'RELATIONSHIP_LINK_NOT_FOUND',
  )
}
