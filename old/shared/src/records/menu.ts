/**
 * Menu item and its reference to an extension.
 *
 * A record type used by both sides (`architecture.md` §9).
 */

import type { PermissionBinding, User } from './auth.js'
import type { Base, ValueOf } from './common.js'
import type { MENU_ITEM_TYPE } from '../enums/menu.js'
import type { Merge } from '../merge.js'
export type MenuExtensionRef = {
  pkg: string
  extensionId: string
}

export type Menu = Merge<
  Base,
  {
    name: string
    slug: string
    type: ValueOf<typeof MENU_ITEM_TYPE>
    table: string | null
    parent: string | null
    url: string | null
    html: string | null
    icon: string | null
    owner: User | string | null
    order: number
    isInitial: boolean
    /** Reference to an extension (only for type=EXTENSION_MODULE). */
    extension: MenuExtensionRef | null
    // Visibility of the menu option (Group|Public|Nobody). null in legacy menus.
    visibility?: PermissionBinding | null
  }
>
