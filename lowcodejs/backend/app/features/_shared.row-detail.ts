import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import { ROW_SHOW_FAILURE } from '#services/row-detail/row-detail.service'
import type { RowShowFailure } from '#services/row-detail/row-detail.service'

/**
 * The refusal of `RowDetailService.show` as an HTTP response. The service returns only
 * the reason; the literal lives here, one place for the row `show` route and for the
 * MCP `card_read` tool, and `openapi:generate` descends down to this function
 * from whoever calls it. It stays in `features/` and not in the `row` module because the
 * MCP belongs to another module.
 */
export function rowShowException(
  t: Translate,
  failure: RowShowFailure,
): HTTPException {
  if (failure.code === ROW_SHOW_FAILURE.TABLE_NOT_FOUND) {
    return HTTPException.NotFound(
      t('common.table_not_found'),
      'TABLE_NOT_FOUND',
    )
  }
  return HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND')
}
