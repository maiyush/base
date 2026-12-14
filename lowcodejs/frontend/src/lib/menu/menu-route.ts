import type { ElementType } from 'react'

import type { Merge } from '@lowcodejs/shared'

export type MenuRouteBaseItem = {
  title: string
  badge?: string
  icon?: ElementType
  iconUrl?: string | null
  type?: string
}

// `url` is a route resolved at runtime (database menus, interpolated extension
// ids): a free string, not the strict `LinkProps['to']` union. The
// navigation is done by the sidebar (`<Link>`/`<a>`) from that string.
export type LinkItem = Merge<
  MenuRouteBaseItem,
  {
    url: string
    items?: never
  }
>

export type CollapsibleItem = Merge<
  MenuRouteBaseItem,
  {
    items: Array<MenuItem>
    url?: string
  }
>

export type MenuItem = CollapsibleItem | LinkItem

export type MenuGroupItem = {
  title: string
  items: Array<MenuItem>
  isLoading?: boolean
}

export type MenuRoute = Array<MenuGroupItem>
