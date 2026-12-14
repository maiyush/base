import { left, right, EXTENSION_TYPE, MENU_ITEM_TYPE } from '@lowcodejs/shared'
import type {
  Either,
  Menu,
  MenuExtensionRef,
  PermissionBinding,
  Table,
  User,
  ValueOf,
} from '@lowcodejs/shared'
import { Service } from 'fastify-decorators'

import { Origins } from '#core/origin'
import { ExtensionRepository } from '#repositories/extension/extension.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { UserRepository } from '#repositories/user/user.repository'
import ExtensionStateService from '#services/extension-state/extension-state.service'
import PermissionService from '#services/permission/permission.service'
import SlugService from '#services/slug/slug.service'
import UserGroupAuthorityService from '#services/user-group-authority/user-group-authority.service'

type MenuItemType = ValueOf<typeof MENU_ITEM_TYPE>

/**
 * Why the URL of an item does not derive: the linked table or extension
 * module is missing, in the trash or inactive. A fact, not an HTTP answer:
 * the menu actions translate it (`_shared.menu-refusal.ts`).
 */
export type MenuUrlRefusal =
  | 'TABLE_REQUIRED'
  | 'TABLE_NOT_FOUND'
  | 'MODULE_REQUIRED'
  | 'MODULE_NOT_FOUND'
  | 'MODULE_INACTIVE'

/** What the URL of an item derives from. */
export type MenuUrlInput = {
  readonly type: MenuItemType
  readonly slug: string
  readonly table: string | null
  readonly extension: MenuExtensionRef | null
}

/** Who sees the menu: the actor, whether privileged and their group closure. */
export type MenuVisibility = {
  readonly user: User | null
  readonly privileged: boolean
  /** Empty when `privileged`: a privileged actor sees all, no binding read. */
  readonly userGroupIds: Set<string>
}

/**
 * What the menu actions ask about other aggregates: the URL an item derives
 * from its linked table or extension module, and who may see an item. No
 * contract (`solid.md` §2): no I/O of its own, the reads go through the
 * contracts it is built with.
 */
@Service()
export default class MenuService {
  constructor(
    private readonly tables: TableRepository,
    private readonly permission: PermissionService,
    private readonly extensionState: ExtensionStateService,
    private readonly extensions: ExtensionRepository,
    private readonly slug: SlugService,
    private readonly users: UserRepository,
    private readonly userGroup: UserGroupAuthorityService,
  ) {}

  /**
   * The item's slug: the normalized name and, under a parent, the
   * `-<parent slug>` suffix. Derived here, not in the validator: Zod does
   * not transform the whole object, and the slug is a business rule.
   */
  slugOf(name: string, parentSlug: string | null): string {
    const slug = this.slug.normalize(name)
    if (!parentSlug) return slug
    return this.slug.normalize(slug.concat('-').concat(parentSlug))
  }

  /**
   * The icon is absent or an object of this installation's storage: same
   * origin as the public API. The shared validator already checked the
   * `/storage/<key>` shape; the origin is known only here. An icon from another
   * host made every user's browser fetch it (tracking, IP and Referer leak).
   */
  isInstallationIcon(icon: string | null | undefined): boolean {
    if (!icon) return true

    const url = URL.parse(icon)
    if (url === null) return false
    return url.origin === new URL(Origins.serverUrl()).origin
  }

  /**
   * The URL derived from the item type, or `null` when the type derives none
   * (EXTERNAL keeps the user's, SEPARATOR does not navigate). The target is
   * checked too: a trashed table or a missing or inactive module refuses.
   */
  async resolveUrl(
    input: MenuUrlInput,
  ): Promise<Either<MenuUrlRefusal, string | null>> {
    // Total over the item types: a new type breaks the build here.
    const BY_TYPE = {
      [MENU_ITEM_TYPE.TABLE]: async (): Promise<
        Either<MenuUrlRefusal, string | null>
      > => {
        const table = await this.linkedTable(input.table)
        if (table.isLeft()) return left(table.value)
        return right('/tables/'.concat(table.value.slug))
      },
      [MENU_ITEM_TYPE.FORM]: async (): Promise<
        Either<MenuUrlRefusal, string | null>
      > => {
        const table = await this.linkedTable(input.table)
        if (table.isLeft()) return left(table.value)
        return right('/tables/'.concat(table.value.slug).concat('/row/create'))
      },
      [MENU_ITEM_TYPE.PAGE]: (): Promise<
        Either<MenuUrlRefusal, string | null>
      > => Promise.resolve(right('/pages/'.concat(input.slug))),
      [MENU_ITEM_TYPE.EXTENSION_MODULE]: async (): Promise<
        Either<MenuUrlRefusal, string | null>
      > => {
        const module = await this.linkedModule(input.extension)
        if (module.isLeft()) return left(module.value)
        return right(
          '/e/'
            .concat(module.value.pkg)
            .concat('/')
            .concat(module.value.extensionId),
        )
      },
      // The URL comes from the user; nothing to derive.
      [MENU_ITEM_TYPE.EXTERNAL]: (): Promise<
        Either<MenuUrlRefusal, string | null>
      > => Promise.resolve(right(null)),
      // Does not navigate.
      [MENU_ITEM_TYPE.SEPARATOR]: (): Promise<
        Either<MenuUrlRefusal, string | null>
      > => Promise.resolve(right(null)),
    } satisfies Record<
      MenuItemType,
      () => Promise<Either<MenuUrlRefusal, string | null>>
    >

    return BY_TYPE[input.type]()
  }

  async visibilityFor(actorUserId?: string): Promise<MenuVisibility> {
    let user: User | null = null
    if (actorUserId) user = await this.users.findActiveView(actorUserId)

    // Privileged (MASTER/ADMINISTRATOR in the group closure, not only in the
    // main group) sees every menu.
    if (await this.userGroup.isPrivileged(user))
      return { user, privileged: true, userGroupIds: new Set() }

    const userGroupIds = await this.userGroup.resolveUserGroupIds(user)
    return { user, privileged: false, userGroupIds }
  }

  /**
   * An item without a binding stays **hidden**: nothing chosen is not public.
   * PUBLIC visible, NOBODY hidden, GROUP visible only to group members, with
   * the transitive closure already in `userGroupIds`. GROUP does not cross
   * with capabilities here: the menu binding is navigation, not an action
   * permission; whoever opens the route still faces the resource guard.
   */
  bindingAllows(
    visibility: PermissionBinding | null | undefined,
    userGroupIds: Set<string>,
  ): boolean {
    return this.permission.bindingAllows(visibility, {
      groupIds: userGroupIds,
      capabilities: new Set(),
      requiredCapability: null,
      whenAbsent: false,
    })
  }

  /**
   * Visible only when the item and every ancestor are: a hidden parent hides
   * the subtree. `byId` maps id to item, to climb the `parent` chain.
   */
  isVisible(
    menu: Menu,
    byId: Map<string, Menu>,
    userGroupIds: Set<string>,
  ): boolean {
    // Guards a cycle in `parent`: a corrupt menu cannot hang the request.
    const guard = new Set<string>()
    let current: Menu | undefined = menu

    while (current) {
      const currentId = String(current._id)
      if (guard.has(currentId)) break
      guard.add(currentId)

      if (!this.bindingAllows(current.visibility, userGroupIds)) return false

      if (!current.parent) break
      current = byId.get(String(current.parent))
    }

    return true
  }

  /** The live linked table, or why the URL does not derive. */
  private async linkedTable(
    tableId: string | null,
  ): Promise<Either<MenuUrlRefusal, Table>> {
    if (!tableId) return left('TABLE_REQUIRED')

    const table = await this.tables.activeDetail(tableId)
    if (!table) return left('TABLE_NOT_FOUND')

    return right(table)
  }

  /** The live and active extension module, or why the URL does not derive. */
  private async linkedModule(
    reference: MenuExtensionRef | null,
  ): Promise<Either<MenuUrlRefusal, MenuExtensionRef>> {
    if (!reference?.pkg || !reference.extensionId)
      return left('MODULE_REQUIRED')

    const catalog = await this.extensions.findLiveByKey({
      pkg: reference.pkg,
      type: EXTENSION_TYPE.MODULE,
      extensionId: reference.extensionId,
    })

    if (!catalog) return left('MODULE_NOT_FOUND')
    // `enabled` comes from the request environment, not from the catalog: the
    // bare entry answered "inactive" for a module turned on in this environment
    // (same reading as `extension-active.middleware.ts`).
    const extension = await this.extensionState.mergeOne(catalog)
    if (!this.extensionState.isActive(extension)) return left('MODULE_INACTIVE')

    return right({ pkg: reference.pkg, extensionId: reference.extensionId })
  }
}
