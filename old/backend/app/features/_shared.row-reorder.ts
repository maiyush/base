import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import { ROW_REORDER_FAILURE } from '#services/row-reorder/row-reorder.service'
import type { RowReorderFailure } from '#services/row-reorder/row-reorder.service'

/**
 * The refusal of `RowReorderService.reorder` as an HTTP response. The service
 * returns only the reason; the literal lives here, one place for the row `reorder`
 * route and for the MCP `card_move` tool, and `openapi:generate` descends down to
 * this function from whoever calls it. It stays in `features/` and not in the
 * `row` module because the MCP belongs to another module.
 */
export function rowReorderException(
  t: Translate,
  failure: RowReorderFailure,
): HTTPException {
  const BY_FAILURE = {
    [ROW_REORDER_FAILURE.TABLE_NOT_FOUND]: (): HTTPException =>
      HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND'),
    [ROW_REORDER_FAILURE.FIELD_NOT_FOUND]: (): HTTPException =>
      HTTPException.NotFound(t('row.order_field_not_found'), 'FIELD_NOT_FOUND'),
    [ROW_REORDER_FAILURE.FIELD_NOT_REORDERABLE]: (): HTTPException =>
      HTTPException.Forbidden(
        t('row.field_not_reorderable'),
        'FIELD_NOT_REORDERABLE',
      ),
  } satisfies Record<RowReorderFailure['code'], () => HTTPException>

  return BY_FAILURE[failure.code]()
}
