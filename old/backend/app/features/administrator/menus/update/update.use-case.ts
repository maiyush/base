import { left, right } from '@lowcodejs/shared'
import type {
  Either,
  Menu as Entity,
  Merge,
  AdministratorMenuUpdatePayload,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithLocale } from '#core/validator'
import { WriteRefusalError } from '#core/write-refusal'
import type { Menu } from '#domain/menu/menu.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  menuIconException,
  menuInitialException,
  menuParentException,
  menuParentNotFoundException,
  menuSlugTakenException,
  menuTypeException,
  menuUrlException,
} from '#features/administrator/menus/_shared.menu-refusal'
import { MenuRepository } from '#repositories/menu/menu.repository'
import type { MenuPlacement } from '#repositories/menu/menu.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import I18nService from '#services/i18n/i18n.service'
import MenuService from '#services/menu/menu.service'

type Response = Either<HTTPException, Entity>
type Payload = Merge<Readonly<AdministratorMenuUpdatePayload>, WithLocale>

/**
 * What the write touched, for the undo: the item as it was read (set right
 * before its save) and the siblings' order before the renumbering.
 */
type MenuUpdateTrail = {
  before: Menu | null
  placements: MenuPlacement[]
}

@Service()
export default class AdministratorMenuUpdateUseCase {
  constructor(
    private readonly menus: MenuRepository,
    private readonly menu: MenuService,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Edits the item and, when it moves or changes position, renumbers the
   * siblings.
   *
   * Compensation (decision #69, Mongo without a transaction): writes the item,
   * then the siblings; a `left` or a throw after the item's save puts the item
   * back as it was read and the siblings in the order they had (`undo`).
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.locale)
    const trail: MenuUpdateTrail = { before: null, placements: [] }
    try {
      if (!this.menu.isInstallationIcon(payload.icon))
        return left(menuIconException(t))

      const menu = await this.menus.findActiveById(payload._id)
      if (!menu) return left(this.menuNotFound(t))
      // The item as read, for the undo below; the entity changes in place.
      const before = await this.menus.findActiveById(payload._id)
      if (!before) return left(this.menuNotFound(t))

      if (payload.type !== undefined) {
        const typed = menu.changeType(payload.type, {
          hasActiveChildren: await this.menus.hasActiveChildren(menu.id),
        })
        if (typed.isLeft()) return left(menuTypeException(t, typed.value))
      }

      if (payload.isInitial !== undefined) {
        const marked = menu.markInitial(payload.isInitial)
        if (marked.isLeft()) return left(menuInitialException(t, marked.value))
      }

      // The slug is the public address of the page (`/pages/<slug>`): renaming
      // does not change it, or saved and shared links turn 404. Only a new
      // parent recomputes it, because the slug carries the parent's suffix.
      // The edit screen sends `parent` on every PATCH, so "changed" compares
      // with the current one, not just the field in the body.
      const parentChanged =
        payload.parent !== undefined &&
        (payload.parent || null) !== (menu.parent || null)

      if (parentChanged) {
        const parentId = payload.parent || null
        const moved = menu.moveUnder(parentId, {
          descendantIds: await this.descendantsWhenMoving(menu, parentId),
        })
        if (moved.isLeft()) return left(menuParentException(t, moved.value))

        let parentSlug: string | null = null
        if (parentId) {
          const parent = await this.menus.findActiveById(parentId)
          if (!parent) return left(menuParentNotFoundException(t))
          parentSlug = parent.slug
        }
        menu.assignSlug(this.menu.slugOf(payload.name ?? menu.name, parentSlug))

        if (
          menu.slug !== before.slug &&
          (await this.menus.slugTaken(menu.slug, menu.id))
        )
          return left(menuSlugTakenException(t))
      }

      // The derivation reads the body's link, falling back to the stored one
      // (`??`): the edit screen sends `null` for links it does not show.
      const linkedTable = payload.table ?? menu.table
      const linkedExtension = payload.extension ?? menu.extension

      menu.edit({
        name: payload.name,
        url: payload.url,
        html: payload.html,
        icon: payload.icon,
        table: payload.table,
        extension: payload.extension,
        visibility: payload.visibility,
      })

      // The final type, not the body's: a PATCH that only changes the linked
      // table sent no `type`, and the derivation was skipped entirely.
      const url = await this.menu.resolveUrl({
        type: menu.type,
        slug: menu.slug,
        table: linkedTable,
        extension: linkedExtension,
      })
      if (url.isLeft()) return left(menuUrlException(t, url.value))
      menu.assignDerivedUrl(url.value)

      const shouldReorderSiblings = parentChanged || payload.order !== undefined

      // What fails midway leaves the item as it was and the siblings in the
      // order they had: Postgres by the unit of work, Mongo by `undo`.
      const result = await this.transaction.run<HTTPException, Entity>(
        async () => {
          let reordered: Menu[] = []

          if (shouldReorderSiblings) {
            const siblings = (
              await this.menus.listActiveChildren(menu.parent)
            ).filter((sibling) => sibling.id !== menu.id)
            trail.placements = siblings.map((sibling) => ({
              id: sibling.id,
              order: sibling.order,
            }))
            let requested = siblings.length
            if (payload.order !== undefined) requested = payload.order
            const position = Math.min(Math.max(requested, 0), siblings.length)
            menu.placeAt(position)
            reordered = [
              ...siblings.slice(0, position),
              menu,
              ...siblings.slice(position),
            ]
          }

          trail.before = before
          await this.menus.save(menu)

          await this.menus.place(
            reordered
              .map((item, index) => ({ id: item.id, order: index }))
              .filter((placement) => placement.id !== menu.id),
          )

          // Removed between the read above and this write: the same answer
          // as when the read misses it, and the Left rolls back the siblings.
          const view = await this.menus.detail(menu.id)
          if (!view) return left(this.menuNotFound(t))
          return right(view)
        },
      )
      if (result.isLeft()) await this.undo(trail)
      return result
    } catch (error) {
      await this.undo(trail)
      const known = ErrorTranslation.systemException(t, error)
      if (known) return left(known)
      // Two simultaneous writes of one slug: the unique index refused the second.
      if (WriteRefusalError.isDuplicateKey(error))
        return left(menuSlugTakenException(t))
      logger.error({ err: error }, '[administrator/menus > update][error]')
      return left(
        HTTPException.InternalServerError(
          t('common.server_error'),
          'ADMINISTRATOR_MENU_UPDATE_ERROR',
        ),
      )
    }
  }

  /**
   * Undoes an edit that failed after the item's save. Best effort: a failure
   * here is logged, and the answer stays the one of the original failure.
   */
  private async undo(trail: MenuUpdateTrail): Promise<void> {
    if (!trail.before) return
    try {
      await this.menus.save(trail.before)
      await this.menus.place(trail.placements)
    } catch (error) {
      logger.error(
        { err: error },
        '[administrator/menus > update][undo] incompleto',
      )
    }
  }

  /** The new parent cannot sit below the item: its subtree, when it has one. */
  private async descendantsWhenMoving(
    menu: Menu,
    parentId: string | null,
  ): Promise<string[]> {
    if (!parentId || parentId === menu.id) return []
    return this.menus.descendantIds(menu.id)
  }

  private menuNotFound(t: Translate): HTTPException {
    return HTTPException.NotFound(t('menu.not_found'), 'MENU_NOT_FOUND')
  }
}
