import type { Translate } from '#core/i18n'
import type {
  TableImportNoFieldsError,
  TableImportPlanError,
} from '#domain/table-import/table-import.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The spreadsheet import facts as HTTP answers (`domain.md` §2). One function
 * per question, so a route documents only the refusals it can give: the
 * `openapi:generate` follows each call down to the function.
 */

/** The session is missing, in the trash, or someone else's. */
export function tableImportNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('common.import_not_found'),
    'FILE_IMPORT_NOT_FOUND',
  )
}

export function tableImportNoFieldsException(
  t: Translate,
  error: TableImportNoFieldsError,
): HTTPException {
  const BY_CODE = {
    FILE_IMPORT_NO_FIELDS: (): HTTPException =>
      HTTPException.BadRequest(
        t('table.file_import_no_fields'),
        'FILE_IMPORT_NO_FIELDS',
        { columns: t('table.field_error_select_field') },
      ),
  } satisfies Record<TableImportNoFieldsError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function tableImportPlanException(
  t: Translate,
  error: TableImportPlanError,
): HTTPException {
  if (error.code === 'FILE_IMPORT_DUPLICATED_FIELD')
    return HTTPException.Conflict(
      t({
        key: 'table.file_import_duplicated_field',
        params: { name: error.name },
      }),
      'FILE_IMPORT_DUPLICATED_FIELD',
      {
        columns: t({
          key: 'table.field_error_duplicated_field',
          params: { name: error.name },
        }),
      },
    )

  return tableImportNoFieldsException(t, error)
}
