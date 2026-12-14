import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import type {
  MenuExtensionRef,
  PermissionBinding,
  ValueOf,
} from '@lowcodejs/shared'

import type { Either } from '#core/either'
import { left, right } from '#core/either'

import type {
  MenuDeleteError,
  MenuInitialError,
  MenuParentError,
  MenuRestoreError,
  MenuTrashError,
  MenuTypeError,
} from './menu.errors'

export type MenuItemType = ValueOf<typeof MENU_ITEM_TYPE>

export type MenuProps = {
  readonly id: string
  name: string
  slug: string
  type: MenuItemType
  table: string | null
  parent: string | null
  url: string | null
  html: string | null
  icon: string | null
  readonly owner: string | null
  order: number
  isInitial: boolean
  extension: MenuExtensionRef | null
  visibility: PermissionBinding | null
  trashed: boolean
  trashedAt: Date | null
  readonly createdAt: Date | null
  readonly updatedAt: Date | null
}

/** What a new item is born with; the rest takes the stored defaults. */
export type MenuCreateInput = {
  readonly id: string
  readonly name: string
  readonly slug: string
  readonly type: MenuItemType
  readonly owner: string | null
  readonly order: number
  readonly table?: string | null
  readonly parent?: string | null
  readonly url?: string | null
  readonly html?: string | null
  readonly icon?: string | null
  readonly isInitial?: boolean
  readonly extension?: MenuExtensionRef | null
  readonly visibility?: PermissionBinding | null
}

/** Fields an edit replaces as they come, with no rule over them. */
export type MenuEdit = {
  readonly name?: string
  readonly url?: string | null
  readonly html?: string | null
  readonly icon?: string | null
  readonly table?: string | null
  readonly extension?: MenuExtensionRef | null
  readonly visibility?: PermissionBinding | null
}

/**
 * A menu item: a navigation entry of a workspace, a page, or a separator that
 * groups other items. The rules that protect it live here; persistence is the
 * `MenuRepository` and the derived URL comes from the `MenuService`.
 */
export class Menu {
  private constructor(private readonly props: MenuProps) {}

  static create(input: MenuCreateInput): Either<MenuInitialError, Menu> {
    const isInitial = input.isInitial ?? false
    if (input.type === MENU_ITEM_TYPE.SEPARATOR && isInitial)
      return left({ code: 'MENU_SEPARATOR_CANNOT_BE_INITIAL' })

    return right(
      new Menu({
        id: input.id,
        name: input.name,
        slug: input.slug,
        type: input.type,
        table: input.table ?? null,
        parent: input.parent ?? null,
        url: input.url ?? null,
        html: input.html ?? null,
        icon: input.icon ?? null,
        owner: input.owner,
        order: input.order,
        isInitial,
        extension: input.extension ?? null,
        visibility: input.visibility ?? null,
        trashed: false,
        trashedAt: null,
        createdAt: null,
        updatedAt: null,
      }),
    )
  }

  /** Rehydration by the repository: the stored data already passed the rules. */
  static restore(props: MenuProps): Menu {
    return new Menu({ ...props })
  }

  /**
   * Would `parent` close a cycle above `id`? The chain climbs `parentOf`, the
   * parent of each item as it will be once the change lands. A broken chain
   * ends at the root.
   */
  static closesCycle(
    id: string,
    parent: string | null,
    parentOf: ReadonlyMap<string, string | null>,
  ): boolean {
    const visited = new Set<string>()
    let current = parent

    while (current) {
      if (current === id || visited.has(current)) return true
      visited.add(current)
      current = parentOf.get(current) ?? null
    }

    return false
  }

  edit(changes: MenuEdit): void {
    if (changes.name !== undefined) this.props.name = changes.name
    if (changes.url !== undefined) this.props.url = changes.url
    if (changes.html !== undefined) this.props.html = changes.html
    if (changes.icon !== undefined) this.props.icon = changes.icon
    if (changes.table !== undefined) this.props.table = changes.table
    if (changes.extension !== undefined)
      this.props.extension = changes.extension
    if (changes.visibility !== undefined)
      this.props.visibility = changes.visibility
  }

  /**
   * A separator groups children: with active ones under it, it cannot turn
   * into a navigable item. Becoming a separator drops the initial page.
   */
  changeType(
    type: MenuItemType,
    context: { readonly hasActiveChildren: boolean },
  ): Either<MenuTypeError, Menu> {
    if (
      this.props.type === MENU_ITEM_TYPE.SEPARATOR &&
      type !== MENU_ITEM_TYPE.SEPARATOR &&
      context.hasActiveChildren
    )
      return left({ code: 'MENU_SEPARATOR_HAS_CHILDREN' })

    this.props.type = type
    if (type === MENU_ITEM_TYPE.SEPARATOR) this.props.isInitial = false
    return right(this)
  }

  /** A separator does not navigate, so it is never the initial page. */
  markInitial(isInitial: boolean): Either<MenuInitialError, Menu> {
    if (this.props.type === MENU_ITEM_TYPE.SEPARATOR && isInitial)
      return left({ code: 'MENU_SEPARATOR_CANNOT_BE_INITIAL' })

    this.props.isInitial = isInitial
    return right(this)
  }

  /** The new parent can be neither the item itself nor one of its descendants. */
  moveUnder(
    parent: string | null,
    context: { readonly descendantIds: ReadonlyArray<string> },
  ): Either<MenuParentError, Menu> {
    if (parent === this.props.id) return left({ code: 'MENU_SELF_PARENT' })
    if (parent && context.descendantIds.includes(parent))
      return left({ code: 'MENU_CIRCULAR_PARENT' })

    this.props.parent = parent
    return right(this)
  }

  /** The slug is derived from the name and the parent (`MenuService.slugOf`). */
  assignSlug(slug: string): void {
    this.props.slug = slug
  }

  /** The URL derived from the type; `null` keeps the one the user typed. */
  assignDerivedUrl(url: string | null): void {
    if (url !== null) this.props.url = url
  }

  placeAt(order: number): void {
    this.props.order = order
  }

  sendToTrash(at: Date): Either<MenuTrashError, Menu> {
    if (this.props.trashed) return left({ code: 'MENU_ALREADY_TRASHED' })

    this.props.trashed = true
    this.props.trashedAt = at
    return right(this)
  }

  /**
   * Back from the trash only when no live item holds the slug and the parent
   * is not in the trash: otherwise two items share the URL, or the item
   * comes back orphan under a trashed parent.
   */
  restoreFromTrash(context: {
    readonly slugTaken: boolean
    readonly parentTrashed: boolean
  }): Either<MenuRestoreError, Menu> {
    if (!this.props.trashed) return left({ code: 'MENU_NOT_TRASHED' })
    if (context.slugTaken) return left({ code: 'MENU_SLUG_TAKEN' })
    if (context.parentTrashed) return left({ code: 'MENU_PARENT_TRASHED' })

    this.props.trashed = false
    this.props.trashedAt = null
    return right(this)
  }

  /**
   * Deleted for good only from the trash. Deleting an item with active
   * children leaves them under a missing parent.
   */
  ensureDeletable(context: {
    readonly hasActiveChildren: boolean
  }): Either<MenuDeleteError, Menu> {
    if (!this.props.trashed) return left({ code: 'MENU_NOT_TRASHED' })
    if (context.hasActiveChildren)
      return left({ code: 'MENU_HAS_ACTIVE_CHILDREN' })
    return right(this)
  }

  get id(): string {
    return this.props.id
  }

  get name(): string {
    return this.props.name
  }

  get slug(): string {
    return this.props.slug
  }

  get type(): MenuItemType {
    return this.props.type
  }

  get parent(): string | null {
    return this.props.parent
  }

  get table(): string | null {
    return this.props.table
  }

  get extension(): MenuExtensionRef | null {
    return this.props.extension
  }

  get order(): number {
    return this.props.order
  }

  snapshot(): Readonly<MenuProps> {
    return { ...this.props }
  }
}
