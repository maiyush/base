import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'
import { rowWriteRestrictedException } from '#features/_shared.row-access-refusal'
import { ROW_EDIT_FAILURE } from '#services/row-edit/row-edit.service'
import type {
  RowCreateFailure,
  RowEditFailure,
} from '#services/row-edit/row-edit.service'

/**
 * The refusals of `RowEditService` as an HTTP response, one function per method. The
 * service returns the reason; the literal lives here, where `openapi:generate`
 * reads it from whoever calls: the row `create` and the MCP `card_create` tool
 * call `rowCreateException`, and whoever edits goes through `RowEditUseCase`
 * (`_shared.row-edit.base.ts`).
 * Two functions, and not one: whoever creates never gets `ROW_NOT_FOUND` nor
 * `OWN_ROW_ONLY`, and calling the edit translation would document them on the route.
 *
 * It stays in `features/` and not in the `row` module because the MCP belongs to another module, and
 * a module does not import another's `_shared`.
 */
export function rowCreateException(
  t: Translate,
  failure: RowCreateFailure,
): HTTPException {
  if (failure.code === ROW_EDIT_FAILURE.TABLE_NOT_FOUND) {
    return HTTPException.NotFound(
      t('common.table_not_found'),
      'TABLE_NOT_FOUND',
    )
  }
  if (failure.code === ROW_EDIT_FAILURE.WRITE_RESTRICTED) {
    return rowWriteRestrictedException(t, failure)
  }
  return HTTPException.UnprocessableEntity(
    t('common.invalid_request'),
    'VALIDATION_ERROR',
    failure.errors,
  )
}

export function rowEditException(
  t: Translate,
  failure: RowEditFailure,
): HTTPException {
  if (failure.code === ROW_EDIT_FAILURE.ROW_NOT_FOUND) {
    return HTTPException.NotFound(t('common.row_not_found'), 'ROW_NOT_FOUND')
  }
  if (failure.code === ROW_EDIT_FAILURE.OWN_ROW_ONLY) {
    return HTTPException.Forbidden(t('row.own_row_only_edit'), 'OWN_ROW_ONLY')
  }
  return rowCreateException(t, failure)
}
