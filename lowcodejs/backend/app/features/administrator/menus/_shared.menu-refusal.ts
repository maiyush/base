import type { Translate } from '#core/i18n'
import type {
  MenuDeleteError,
  MenuInitialError,
  MenuParentError,
  MenuRestoreError,
  MenuTrashError,
  MenuTypeError,
} from '#domain/menu/menu.errors'
import HTTPException from '#exceptions/http.exception'
import type { MenuUrlRefusal } from '#services/menu/menu.service'

/**
 * The menu facts as HTTP answers (`domain.md` §2). One function per question,
 * so a route documents only the refusals it can give: the `openapi:generate`
 * follows each call down to the function.
 */
export function menuInitialException(
  t: Translate,
  error: MenuInitialError,
): HTTPException {
  const BY_CODE = {
    MENU_SEPARATOR_CANNOT_BE_INITIAL: (): HTTPException =>
      HTTPException.BadRequest(
        t('menu.separator_cannot_be_home'),
        'INVALID_PARAMETERS',
        { isInitial: t('menu.separator_cannot_be_home') },
      ),
  } satisfies Record<MenuInitialError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function menuTypeException(
  t: Translate,
  error: MenuTypeError,
): HTTPException {
  const BY_CODE = {
    MENU_SEPARATOR_HAS_CHILDREN: (): HTTPException =>
      HTTPException.Conflict(
        t('menu.separator_has_children'),
        'SEPARATOR_HAS_CHILDREN',
        { type: t('menu.separator_has_children') },
      ),
  } satisfies Record<MenuTypeError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function menuParentException(
  t: Translate,
  error: MenuParentError,
): HTTPException {
  const BY_CODE = {
    MENU_SELF_PARENT: (): HTTPException =>
      HTTPException.BadRequest(t('menu.self_parent'), 'CIRCULAR_REFERENCE', {
        parent: t('menu.self_parent'),
      }),
    MENU_CIRCULAR_PARENT: (): HTTPException =>
      HTTPException.BadRequest(
        t('menu.circular_reference'),
        'CIRCULAR_REFERENCE',
        { parent: t('menu.circular_reference') },
      ),
  } satisfies Record<MenuParentError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** The parent named in the body is missing or in the trash. */
export function menuParentNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(
    t('menu.parent_menu_not_found'),
    'PARENT_MENU_NOT_FOUND',
    { parent: t('menu.parent_menu_not_found') },
  )
}

/** The icon is not an object of this installation's storage. */
export function menuIconException(t: Translate): HTTPException {
  return HTTPException.BadRequest(
    t('menu.icon_not_from_storage'),
    'INVALID_PARAMETERS',
    { icon: t('menu.icon_not_from_storage') },
  )
}

/** Another live item holds the slug. */
export function menuSlugTakenException(t: Translate): HTTPException {
  return HTTPException.Conflict(
    t('menu.already_exists'),
    'MENU_ALREADY_EXISTS',
    {
      name: t('menu.already_exists'),
    },
  )
}

/** No item with the id, live or in the trash. */
export function menuNotFoundException(t: Translate): HTTPException {
  return HTTPException.NotFound(t('menu.not_found'), 'MENU_NOT_FOUND')
}

/** Lifecycle state, not existence: the item is there, on the other side. */
function menuNotArchivedException(t: Translate): HTTPException {
  return HTTPException.Conflict(t('menu.not_trashed'), 'MENU_NOT_ARCHIVED')
}

export function menuTrashException(
  t: Translate,
  error: MenuTrashError,
): HTTPException {
  const BY_CODE = {
    MENU_ALREADY_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('menu.already_trashed'),
        'MENU_ALREADY_ARCHIVED',
      ),
  } satisfies Record<MenuTrashError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function menuRestoreException(
  t: Translate,
  error: MenuRestoreError,
): HTTPException {
  const BY_CODE = {
    MENU_NOT_TRASHED: (): HTTPException => menuNotArchivedException(t),
    MENU_SLUG_TAKEN: (): HTTPException => menuSlugTakenException(t),
    // A child restored under a trashed parent became an active orphan, and the
    // parent could no longer be deleted. Restore the parent first.
    MENU_PARENT_TRASHED: (): HTTPException =>
      HTTPException.Conflict(
        t('menu.parent_menu_trashed'),
        'PARENT_MENU_TRASHED',
      ),
  } satisfies Record<MenuRestoreError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

export function menuDeleteException(
  t: Translate,
  error: MenuDeleteError,
): HTTPException {
  const BY_CODE = {
    MENU_NOT_TRASHED: (): HTTPException => menuNotArchivedException(t),
    MENU_HAS_ACTIVE_CHILDREN: (): HTTPException =>
      HTTPException.Conflict(t('menu.has_children'), 'MENU_HAS_CHILDREN'),
  } satisfies Record<MenuDeleteError['code'], () => HTTPException>

  return BY_CODE[error.code]()
}

/** Why the URL of the item does not derive from its linked table or module. */
export function menuUrlException(
  t: Translate,
  refusal: MenuUrlRefusal,
): HTTPException {
  const BY_REFUSAL = {
    TABLE_REQUIRED: (): HTTPException =>
      HTTPException.BadRequest(
        t('menu.table_required_for_type'),
        'INVALID_PARAMETERS',
        { table: t('menu.table_required_for_type') },
      ),
    TABLE_NOT_FOUND: (): HTTPException =>
      HTTPException.NotFound(t('common.table_not_found'), 'TABLE_NOT_FOUND', {
        table: t('common.table_not_found'),
      }),
    MODULE_REQUIRED: (): HTTPException =>
      HTTPException.BadRequest(
        t('menu.extension_module_required'),
        'INVALID_PARAMETERS',
        { extension: t('menu.extension_module_required') },
      ),
    MODULE_NOT_FOUND: (): HTTPException =>
      HTTPException.NotFound(
        t('menu.extension_not_found'),
        'EXTENSION_NOT_FOUND',
        { extension: t('menu.extension_not_found') },
      ),
    MODULE_INACTIVE: (): HTTPException =>
      HTTPException.BadRequest(
        t('menu.extension_not_active'),
        'EXTENSION_NOT_ACTIVE',
        { extension: t('menu.extension_not_active') },
      ),
  } satisfies Record<MenuUrlRefusal, () => HTTPException>

  return BY_REFUSAL[refusal]()
}
