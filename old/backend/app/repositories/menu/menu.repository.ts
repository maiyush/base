import type { Menu as MenuRecord } from '@lowcodejs/shared'

import type { Menu } from '#domain/menu/menu.entity'

/**
 * The stored path behind each `order-*` parameter of the listing and the
 * export. The listing adds `order-owner` (`owner.name`, sorted through the
 * users), which the export does not declare; each use-case closes the map
 * with `satisfies Record<OrderParam<Payload>, string>`.
 */
export const MENU_SORT_PATH = {
  'order-name': 'name',
  'order-position': 'order',
  'order-slug': 'slug',
  'order-type': 'type',
  'order-created-at': 'createdAt',
} as const

/** The filter of the menu listing and its CSV export. */
export type MenuListCriteria = {
  readonly trashed: boolean
  /** Matches name or slug, accent-insensitive. */
  readonly search?: string
}

export type MenuSortDirection = 'asc' | 'desc'

/** A page of the listing, sorted by stored paths (`owner.name` included). */
export type MenuPageCriteria = {
  readonly trashed: boolean
  readonly search?: string
  readonly sort: Readonly<Record<string, MenuSortDirection>>
  readonly skip: number
  readonly limit: number
}

/** A new position for an item; `parent` only when it moves too. */
export type MenuPlacement = {
  readonly id: string
  readonly order: number
  readonly parent?: string | null
}

/**
 * The menu items of the current workspace (`domain.md` §5). Writing paths take
 * and return the `Menu` entity; listing and detail return the response shape
 * (`MenuRecord`, with the owner loaded) straight from the query. Every read leaves
 * the trash out unless the method says otherwise.
 */
export abstract class MenuRepository {
  /** A fresh id for `Menu.create`. */
  abstract nextId(): string

  abstract findActiveById(id: string): Promise<Menu | null>

  abstract findTrashedById(id: string): Promise<Menu | null>

  abstract findActiveBySlug(slug: string): Promise<Menu | null>

  abstract findActiveByIds(ids: ReadonlyArray<string>): Promise<Menu[]>

  abstract findTrashedByIds(ids: ReadonlyArray<string>): Promise<Menu[]>

  abstract listTrashed(): Promise<Menu[]>

  /** The live children of `parent` (the root for `null`), by position then name. */
  abstract listActiveChildren(parent: string | null): Promise<Menu[]>

  abstract countActiveChildren(parent: string | null): Promise<number>

  abstract hasActiveChildren(id: string): Promise<boolean>

  /** The ids of the whole subtree below the item, trash included. */
  abstract descendantIds(id: string): Promise<string[]>

  /** The parent of every live item, for walking the hierarchy. */
  abstract parentsOfActive(): Promise<Map<string, string | null>>

  /** Does another live item hold the slug? `exceptId` is the item itself. */
  abstract slugTaken(slug: string, exceptId?: string): Promise<boolean>

  /**
   * Inserts the item. The initial page is unique per workspace: when the new
   * item is initial, the others stop being it.
   */
  abstract create(menu: Menu): Promise<void>

  /** Writes the item's state, with the same initial page rule as `create`. */
  abstract save(menu: Menu): Promise<void>

  /** Moves live children of `parent` from position `from` on by `by`. */
  abstract shiftChildren(
    parent: string | null,
    from: number,
    by: number,
  ): Promise<void>

  /** Writes positions (and parents, when given) of many items. */
  abstract place(placements: ReadonlyArray<MenuPlacement>): Promise<void>

  /**
   * Sends the live items among `ids` **and every live descendant** to the
   * trash; how many went. A subtree goes together: without the cascade a child
   * stays in the menu under a parent that left it.
   */
  abstract trashSubtrees(ids: ReadonlyArray<string>, at: Date): Promise<number>

  /** Brings the trashed items among `ids` back; how many came. */
  abstract restore(ids: ReadonlyArray<string>): Promise<number>

  /** Deletes for good; how many went. */
  abstract delete(ids: ReadonlyArray<string>): Promise<number>

  /** The item as the detail shows it, trash included. */
  abstract detail(id: string): Promise<MenuRecord | null>

  /** Every live item, by position then name: the sidebar feed. */
  abstract listActiveView(): Promise<MenuRecord[]>

  /** The live children of an item, by position, as the detail lists them. */
  abstract listActiveChildrenView(parent: string): Promise<MenuRecord[]>

  /** The live PAGE item of the slug. */
  abstract findActivePage(slug: string): Promise<MenuRecord | null>

  /** Every match of the listing, by position in `direction`. */
  abstract listMatching(
    criteria: MenuListCriteria,
    direction: MenuSortDirection,
  ): Promise<MenuRecord[]>

  abstract pageMatching(criteria: MenuPageCriteria): Promise<MenuRecord[]>

  abstract countMatching(criteria: MenuListCriteria): Promise<number>

  /** The items of these ids, trash included: the audit log names deleted ones. */
  abstract findManyByIds(ids: ReadonlyArray<string>): Promise<MenuRecord[]>

  /** Name by id, trash included. */
  abstract namesByIds(ids: ReadonlyArray<string>): Promise<Map<string, string>>
}
