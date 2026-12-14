import { TABLE_ID_DENIAL, MATERIALIZATION_REFUSAL } from '@lowcodejs/shared'
import type {
  RelationshipBindRefusal,
  RelationshipMaterializeRefusal,
  RelationshipPreflightRefusal,
  RelationshipSyncRefusal,
} from '@lowcodejs/shared'

import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'

import { tableIdDenialException } from './_shared.access-refusal'

/**
 * The refusals of `RelationshipMaterializationUseCase` as an HTTP response, for
 * the `field` and `relationship` modules. The service returns only the reason; the
 * literal lives here, one function per service method, so the route does not
 * document another's refusal. The import worker publishes the preflight and
 * materialization ones as a job fact (DECISIONS #58).
 */
export function relationshipSyncException(
  t: Translate,
  refusal: RelationshipSyncRefusal,
): HTTPException {
  if (refusal === MATERIALIZATION_REFUSAL.NOT_MATERIALIZED) {
    return HTTPException.BadRequest(
      t('relationship.not_materialized'),
      'RELATIONSHIP_NOT_MATERIALIZED',
    )
  }
  return HTTPException.NotFound(
    t('relationship.definition_not_found'),
    'RELATIONSHIP_DEFINITION_NOT_FOUND',
  )
}

export function relationshipBindException(
  t: Translate,
  refusal: RelationshipBindRefusal,
): HTTPException {
  if (
    refusal !== MATERIALIZATION_REFUSAL.ENDPOINT_NOT_FOUND &&
    refusal.denied !== TABLE_ID_DENIAL.TABLE_HIDDEN
  )
    return tableIdDenialException(t, refusal.denied)
  return HTTPException.NotFound(
    t('relationship.endpoint_not_found'),
    'RELATIONSHIP_ENDPOINT_NOT_FOUND',
  )
}

/**
 * The refusals of the relationship preflight and materialization as a response:
 * the field and schema import routes answer with them, and so does the
 * table import worker.
 */
export function relationshipPreflightException(
  t: Translate,
  refusal: RelationshipPreflightRefusal,
): HTTPException {
  if (refusal === MATERIALIZATION_REFUSAL.CONFIG_MISSING) {
    return HTTPException.BadRequest(
      t('http.relationship_config_missing'),
      'RELATIONSHIP_CONFIG_MISSING',
    )
  }
  // A target table the actor reaches by no action answers like a missing one
  // (`backend.md` §4.6, uniform 404).
  if (
    refusal !== MATERIALIZATION_REFUSAL.TARGET_NOT_FOUND &&
    refusal.denied !== TABLE_ID_DENIAL.TABLE_HIDDEN
  )
    return tableIdDenialException(t, refusal.denied)
  return HTTPException.NotFound(
    t('http.relationship_target_not_found'),
    'RELATIONSHIP_TARGET_NOT_FOUND',
  )
}

export function relationshipMaterializeException(
  t: Translate,
  refusal: RelationshipMaterializeRefusal,
): HTTPException {
  if (refusal === MATERIALIZATION_REFUSAL.MIRROR_SLUG_MISSING) {
    return HTTPException.UnprocessableEntity(
      t('http.field_slug_required'),
      'INVALID_FIELD_SLUG',
      { slug: t('http.field_error_slug_required') },
    )
  }
  if (refusal === MATERIALIZATION_REFUSAL.MIRROR_SLUG_UNSAFE) {
    return HTTPException.UnprocessableEntity(
      t('http.invalid_field_slug'),
      'INVALID_FIELD_SLUG',
      { slug: t('http.field_error_slug_reserved_chars') },
    )
  }
  return relationshipPreflightException(t, refusal)
}
