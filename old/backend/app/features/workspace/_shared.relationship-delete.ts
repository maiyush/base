import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import { tableIdDenialException } from '#features/_shared.access-refusal'
import type { RelationshipDeleteRefusal } from '#services/relationship-deletion/relationship-deletion.service'

/**
 * The refusal of the relationships' `onDelete` as an HTTP response, for the three
 * routes that delete rows (`delete`, `bulk-delete`, `empty-trash`). The service
 * returns only the reason; the literal lives here.
 */
export function relationshipDeleteException(
  t: Translate,
  refusal: RelationshipDeleteRefusal,
): HTTPException {
  // The literal, and not `RELATIONSHIP_DELETE_REFUSAL`: `_shared` does not import a
  // value from `services/` (`backend.md` §4.9); the type checks the text.
  if (refusal === 'RESTRICT')
    return HTTPException.Conflict(
      t('row.relationship_delete_restrict'),
      'RELATIONSHIP_DELETE_RESTRICT',
    )
  return tableIdDenialException(t, refusal.denied)
}
