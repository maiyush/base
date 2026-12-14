import { Slug } from '@lowcodejs/shared'
import type { TableProvisionRefusal } from '@lowcodejs/shared'

import type { Translate } from '#core/i18n'
import type { TableLookupError } from '#domain/table/table.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The table the use-case read vanished before its layout write (`attachField`,
 * `writeFieldLayout`...): the empty write is the same 404 as the empty read.
 */
export function tableNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND')
}

/**
 * The group lookup refusal (`groupLookup`, `RowGroupUseCase.resolveGroup`) as an
 * HTTP response. The lookup returns only the fact; the literal lives here, one place
 * for the `field` and `row` modules, and `openapi:generate` descends down to this
 * function from whoever calls it. Whoever only asks about the table writes
 * `TABLE_NOT_FOUND` in its own use-case: calling this translation would document
 * `GROUP_NOT_FOUND` on the route.
 */
export function tableLookupException(
  t: Translate,
  refusal: TableLookupError,
): HTTPException {
  if (refusal.code === 'TABLE_NOT_FOUND') {
    return HTTPException.NotFound(
      t('common.table_not_found'),
      'TABLE_NOT_FOUND',
    )
  }
  return HTTPException.NotFound(t('common.group_not_found'), 'GROUP_NOT_FOUND')
}

/**
 * The table provisioning refusal (`Table.provisionRefusal`) as a response: the 422 of a table or field
 * slug. The service returns only the reason; the literal lives here, for the
 * table routes; the import workers publish the same `code` as a job
 * fact, and the BPM tool translates it in its own `_shared`.
 */
export function tableProvisionException(
  t: Translate,
  refusal: TableProvisionRefusal,
): HTTPException {
  if (refusal.code === 'UNSAFE_FIELD_SLUG') {
    return HTTPException.UnprocessableEntity(
      t('http.invalid_field_slug'),
      'INVALID_FIELD_SLUG',
      { slug: Slug.UNSAFE_REASON },
    )
  }
  let reason = Slug.UNSAFE_REASON
  if (refusal.code === 'INVALID_TABLE_SLUG') reason = refusal.reason
  return HTTPException.UnprocessableEntity(
    t('http.invalid_table_slug'),
    'INVALID_TABLE_SLUG',
    { slug: reason },
  )
}
