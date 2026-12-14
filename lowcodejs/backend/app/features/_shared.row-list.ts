import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import { ROW_LIST_FAILURE } from '#services/row-list/row-list.service'
import type { RowListFailure } from '#services/row-list/row-list.service'

/**
 * The refusal of `RowListService.paginate` as an HTTP response. The service returns
 * only the reason; the literal lives here, one place for the row `paginated` route and
 * for the MCP read tools, and `openapi:generate` descends down to this
 * function from whoever calls it. It stays in `features/` and not in the `row` module
 * because the MCP belongs to another module.
 */
export function rowListException(
  t: Translate,
  failure: RowListFailure,
): HTTPException {
  if (failure.code === ROW_LIST_FAILURE.TABLE_NOT_FOUND) {
    return HTTPException.NotFound(
      t('common.table_not_found'),
      'TABLE_NOT_FOUND',
    )
  }

  // An `$in` filter above the ceiling: the relationship cites the field, the rest does not.
  const { overflow } = failure
  if (overflow.slug) {
    return HTTPException.BadRequest(
      t({
        key: 'row.filter_too_many_values',
        params: { slug: overflow.slug, max: String(overflow.max) },
      }),
      'FILTER_TOO_MANY_VALUES',
      {
        [overflow.slug]: t({
          key: 'row.field_error_filter_too_many_values',
          params: { max: overflow.max },
        }),
      },
    )
  }
  return HTTPException.BadRequest(
    t({
      key: 'row.filter_too_many_values_any',
      params: { max: String(overflow.max) },
    }),
    'FILTER_TOO_MANY_VALUES',
  )
}
