import type { Translate } from '#core/i18n'
import HTTPException from '#exceptions/http.exception'

/**
 * The template facts as HTTP answers (`domain.md` §2). A template that is not
 * in the catalog, or a file the manifest does not declare, is the same 404:
 * the answer never says which of the two it was.
 */
export function templateNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('setting.template_not_found'),
    'TEMPLATE_NOT_FOUND',
  )
}
