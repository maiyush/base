import { I18nText } from '#core/i18n'
import type { Translate } from '#core/i18n'
import type {
  TableAccessError,
  TablePurgeError,
  TableRenameError,
  TableRestoreError,
  TableTrashError,
} from '#domain/table/table.errors'
import HTTPException from '#exceptions/http.exception'

/**
 * The table facts as HTTP answers (`domain.md` §2). One function per question,
 * so a route documents only the refusals it can give: the `openapi:generate`
 * follows each call down to the function. The lookup refusal of the field and
 * row modules lives in `#features/_shared.table-refusal`.
 */

/** No table of the route slug (or one the actor may not see). */
export function tableNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND')
}

/**
 * The slug does not name a table: the `SlugService` sentence, or reserved.
 * The sentence is born in the service, outside the catalog, so it goes out as
 * written (`untranslated`).
 */
export function invalidTableSlugException(
  t: Translate,
  message: string,
): HTTPException {
  return HTTPException.UnprocessableEntity(
    t(I18nText.untranslated(message)),
    'INVALID_TABLE_SLUG',
    { name: message },
  )
}

/** Another table holds the slug, in the trash too. */
export function tableSlugTakenException(t: Translate): HTTPException {
  return HTTPException.Conflict(
    t('table.already_exists'),
    'TABLE_ALREADY_EXISTS',
    {
      name: t('table.already_exists'),
    },
  )
}

export function tableRenameException(
  t: Translate,
  error: TableRenameError,
): HTTPException {
  const BY_CODE = {
    TABLE_SLUG_TAKEN: (): HTTPException => tableSlugTakenException(t),
  } satisfies Record<TableRenameError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function tableAccessException(
  t: Translate,
  error: TableAccessError,
): HTTPException {
  const BY_CODE = {
    TABLE_OWNER_CHANGE_FORBIDDEN: (): HTTPException =>
      HTTPException.Forbidden(
        t('table.owner_change_forbidden'),
        'OWNER_CHANGE_FORBIDDEN',
      ),
  } satisfies Record<TableAccessError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function tableTrashException(
  t: Translate,
  error: TableTrashError,
): HTTPException {
  const BY_CODE = {
    TABLE_ALREADY_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('table.already_trashed'),
        'TABLE_ALREADY_ARCHIVED',
      ),
  } satisfies Record<TableTrashError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function tableRestoreException(
  t: Translate,
  error: TableRestoreError,
): HTTPException {
  const BY_CODE = {
    TABLE_NOT_TRASHED: (): HTTPException =>
      HTTPException.Conflict(t('table.not_trashed'), 'TABLE_NOT_ARCHIVED'),
    // Restoring would duplicate the data collection, keyed by the slug.
    TABLE_SLUG_ACTIVE: (): HTTPException =>
      HTTPException.Conflict(
        t('table.slug_already_active'),
        'SLUG_ALREADY_ACTIVE',
      ),
  } satisfies Record<TableRestoreError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function tablePurgeException(
  t: Translate,
  error: TablePurgeError,
): HTTPException {
  const BY_CODE = {
    TABLE_NOT_IN_TRASH: (): HTTPException =>
      HTTPException.Conflict(
        t('table.not_trashed_for_delete'),
        'TABLE_NOT_ARCHIVED',
      ),
  } satisfies Record<TablePurgeError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}
