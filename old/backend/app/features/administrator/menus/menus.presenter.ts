import type { Menu as MenuRecord, Merge } from '@lowcodejs/shared'

import type { Menu } from '#domain/menu/menu.entity'

/**
 * A linked item as the detail shows it. The stored `parent` and `table` are
 * ids, but the response declares objects: serialized as ids they reached the
 * edit form as `{}`, and the next PATCH erased both links.
 */
export type MenuRef = {
  _id: string
  name: string
  slug: string
  type?: string
}

export type MenuShowView = Merge<
  Omit<MenuRecord, 'parent' | 'table'>,
  {
    children: MenuRecord[]
    parent: MenuRef | null
    table: MenuRef | null
  }
>

/** Menu entity and read models → the response shapes of the menu actions. */
export class MenuPresenter {
  static ref(menu: Menu): MenuRef {
    return { _id: menu.id, name: menu.name, slug: menu.slug, type: menu.type }
  }

  static show(
    menu: MenuRecord,
    related: {
      readonly children: MenuRecord[]
      readonly parent: MenuRef | null
      readonly table: MenuRef | null
    },
  ): MenuShowView {
    return {
      ...menu,
      parent: related.parent,
      table: related.table,
      children: related.children,
    }
  }
}
