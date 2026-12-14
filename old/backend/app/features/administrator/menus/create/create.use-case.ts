import { left, right } from '@lowcodejs/shared'
import type {
  AdministratorMenuCreatePayload,
  Either,
  Menu as Entity,
  Merge,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import type { Translate } from '#core/i18n'
import { logger } from '#core/logger'
import type { WithActor } from '#core/validator'
import { WriteRefusalError } from '#core/write-refusal'
import { Menu } from '#domain/menu/menu.entity'
import { ErrorTranslation } from '#exceptions/handler'
import HTTPException from '#exceptions/http.exception'
import {
  menuIconException,
  menuInitialException,
  menuParentNotFoundException,
  menuSlugTakenException,
  menuUrlException,
} from '#features/administrator/menus/_shared.menu-refusal'
import { MenuRepository } from '#repositories/menu/menu.repository'
import type { MenuPlacement } from '#repositories/menu/menu.repository'
import { UnitOfWork } from '#repositories/unit-of-work/unit-of-work'
import I18nService from '#services/i18n/i18n.service'
import MenuService from '#services/menu/menu.service'

type Response = Either<HTTPException, Entity>
type Payload = Readonly<Merge<AdministratorMenuCreatePayload, WithActor>>

/**
 * What the write touched, for the undo: the item's id (set right before its
 * insert) and the siblings' order before the shift.
 */
type MenuCreateTrail = {
  created: string | null
  placements: MenuPlacement[] | null
}

@Service()
export default class AdministratorMenuCreateUseCase {
  constructor(
    private readonly menus: MenuRepository,
    private readonly menu: MenuService,
    private readonly transaction: UnitOfWork,
    private readonly i18n: I18nService,
  ) {}

  /**
   * Creates the item; with a position, the siblings from it on move down one
   * place first.
   *
   * Compensation (decision #69, Mongo without a transaction): shifts the
   * siblings, then inserts the item; a `left` or a throw after the shift
   * removes the item, when it was stored, and puts the siblings back in the
   * order they had (`undo`).
   */
  async execute(payload: Payload): Promise<Response> {
    const t = this.i18n.translator(payload.actor.locale)
    const trail: MenuCreateTrail = { created: null, placements: null }
    try {
      if (!this.menu.isInstallationIcon(payload.icon))
        return left(menuIconException(t))

      const parentId = payload.parent ?? null
      let parentSlug: string | null = null
      if (parentId) {
        const parent = await this.menus.findActiveById(parentId)
        if (!parent) return left(menuParentNotFoundException(t))
        parentSlug = parent.slug
      }

      const slug = this.menu.slugOf(payload.name, parentSlug)
      if (await this.menus.slugTaken(slug))
        return left(menuSlugTakenException(t))

      const created = Menu.create({
        id: this.menus.nextId(),
        name: payload.name,
        slug,
        type: payload.type,
        owner: payload.actor.id,
        order: 0,
        table: payload.table,
        parent: parentId,
        url: payload.url,
        html: payload.html,
        icon: payload.icon,
        isInitial: payload.isInitial,
        extension: payload.extension,
        visibility: payload.visibility,
      })
      if (created.isLeft()) return left(menuInitialException(t, created.value))
      const menu = created.value

      const url = await this.menu.resolveUrl({
        type: menu.type,
        slug,
        table: menu.table,
        extension: menu.extension,
      })
      if (url.isLeft()) return left(menuUrlException(t, url.value))
      menu.assignDerivedUrl(url.value)

      const siblingCount = await this.menus.countActiveChildren(parentId)

      // Shifting the siblings and the insert in one transaction (decision
      // #53); the menus live in Mongo, so it is `undo` that leaves the
      // siblings where they were when the insert fails.
      const result = await this.transaction.run<HTTPException, Entity>(
        async () => {
          // Without a position the item goes last. With one ("insert after
          // X"), the siblings from that position on move down one place:
          // writing only the requested `order` left two items on one number.
          let order = siblingCount
          if (payload.order !== undefined) {
            order = Math.min(Math.max(payload.order, 0), siblingCount)
            trail.placements = (
              await this.menus.listActiveChildren(parentId)
            ).map((sibling) => ({ id: sibling.id, order: sibling.order }))
            await this.menus.shiftChildren(parentId, order, 1)
          }
          menu.placeAt(order)

          trail.created = menu.id
          await this.menus.create(menu)

          const view = await this.menus.detail(menu.id)
          if (!view) return left(this.internalError(t))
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
      logger.error({ err: error }, '[administrator/menus > create][error]')
      return left(this.internalError(t))
    }
  }

  /**
   * Undoes a creation that failed after the shift. Best effort: a failure
   * here is logged, and the answer stays the one of the original failure.
   */
  private async undo(trail: MenuCreateTrail): Promise<void> {
    try {
      if (trail.created) await this.menus.delete([trail.created])
      if (trail.placements) await this.menus.place(trail.placements)
    } catch (error) {
      logger.error(
        { err: error },
        '[administrator/menus > create][undo] incompleto',
      )
    }
  }

  private internalError(t: Translate): HTTPException {
    return HTTPException.InternalServerError(
      t('common.server_error'),
      'ADMINISTRATOR_MENU_CREATE_ERROR',
    )
  }
}
