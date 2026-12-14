import {
  ClockCounterClockwiseIcon,
  GearIcon,
  IdentificationCardIcon,
  ListIcon,
  PuzzlePieceIcon,
  SelectionIcon,
  StackIcon,
  StorefrontIcon,
  TableIcon,
  UserIcon,
  UsersIcon,
  WarningIcon,
  WrenchIcon,
} from '@phosphor-icons/react'
import { linkOptions } from '@tanstack/react-router'

import { AREA_CAPABILITY, MENU_ITEM_TYPE } from '#/lib/entity'
import { hasAreaCapability } from '#/lib/menu/menu-access-permissions'
import { m } from '#/paraglide/messages.js'
import type {
  AdministratorMenuShowResponse,
  Merge,
  ValueOf,
} from '@lowcodejs/shared'

import { groupByParent } from './menu-ref'
import type {
  CollapsibleItem,
  LinkItem,
  MenuItem,
  MenuRoute,
} from './menu-route'

// The fixed destinations of the system menu, checked against the route tree:
// a renamed or removed route breaks the build instead of leaving a dead link.
// Database menus and extension ids stay free strings in `MenuItem`.
const SYSTEM_LINKS = {
  logs: linkOptions({ to: '/logs' }),
  errorLogs: linkOptions({ to: '/error-logs' }),
  tables: linkOptions({ to: '/tables' }),
  settings: linkOptions({ to: '/settings' }),
  menus: linkOptions({ to: '/menus' }),
  groups: linkOptions({ to: '/groups' }),
  users: linkOptions({ to: '/users' }),
  userMetadataGroups: linkOptions({ to: '/user-metadata-groups' }),
  tools: linkOptions({ to: '/tools' }),
  extensions: linkOptions({ to: '/extensions' }),
  workspaces: linkOptions({ to: '/workspaces' }),
  profile: linkOptions({ to: '/profile' }),
}

// System area items with the capability that unlocks them. Items with neither capability
// nor `privileged` (Tables, Profile) are always visible to the authenticated user.
// `Merge` per variant, not over `MenuItem`: `Merge` maps `keyof`, which would collapse
// the union (CollapsibleItem | LinkItem).
type CapabilityFlags = {
  capability?: string
  // Privilege ruler (MASTER/ADMINISTRATOR) instead of capability, for what
  // the backend protects with `RoleMiddleware` and not with `PermissionMiddleware`.
  privileged?: boolean
  // Only MASTER, like the backend `RoleMiddleware` (no capability unlocks it).
  masterOnly?: boolean
}
type CapabilityMenuItem =
  Merge<CollapsibleItem, CapabilityFlags> | Merge<LinkItem, CapabilityFlags>

// System submenu, in place of its own group that was its sibling. Both
// screens are MASTER/ADMINISTRATOR on the backend (`RoleMiddleware`).
const HISTORY_ITEMS: Array<MenuItem> = [
  {
    get title(): string {
      return m.layout_menu_history_user_actions()
    },
    url: SYSTEM_LINKS.logs.to,
    icon: ClockCounterClockwiseIcon,
  },
  {
    get title(): string {
      return m.layout_menu_history_system_errors()
    },
    url: SYSTEM_LINKS.errorLogs.to,
    icon: WarningIcon,
  },
]

const SYSTEM_ITEMS: Array<CapabilityMenuItem> = [
  {
    get title(): string {
      return m.layout_menu_tables()
    },
    url: SYSTEM_LINKS.tables.to,
    icon: TableIcon,
  },
  {
    get title(): string {
      return m.layout_menu_settings()
    },
    url: SYSTEM_LINKS.settings.to,
    icon: GearIcon,
    capability: AREA_CAPABILITY.MANAGE_SETTINGS,
  },
  {
    get title(): string {
      return m.layout_menu_menus()
    },
    url: SYSTEM_LINKS.menus.to,
    icon: ListIcon,
    capability: AREA_CAPABILITY.MANAGE_MENU,
  },
  {
    get title(): string {
      return m.layout_menu_groups()
    },
    url: SYSTEM_LINKS.groups.to,
    icon: SelectionIcon,
    capability: AREA_CAPABILITY.MANAGE_USER_GROUPS,
  },
  {
    get title(): string {
      return m.layout_menu_users()
    },
    url: SYSTEM_LINKS.users.to,
    icon: UsersIcon,
    capability: AREA_CAPABILITY.MANAGE_USERS,
  },
  {
    get title(): string {
      return m.layout_menu_user_metadata()
    },
    url: SYSTEM_LINKS.userMetadataGroups.to,
    icon: IdentificationCardIcon,
    masterOnly: true,
  },
  {
    get title(): string {
      return m.layout_menu_tools()
    },
    url: SYSTEM_LINKS.tools.to,
    icon: WrenchIcon,
    capability: AREA_CAPABILITY.MANAGE_TOOLS,
  },
  {
    get title(): string {
      return m.layout_menu_extensions()
    },
    url: SYSTEM_LINKS.extensions.to,
    icon: PuzzlePieceIcon,
    capability: AREA_CAPABILITY.MANAGE_TOOLS,
  },
  // Extension module (`core/repository`), not an area route: the URL is free in
  // `MenuItem` and the real access is the module's own.
  {
    get title(): string {
      return m.layout_menu_repository()
    },
    url: '/e/core/repository',
    icon: StorefrontIcon,
    capability: AREA_CAPABILITY.MANAGE_TOOLS,
  },
  {
    get title(): string {
      return m.layout_menu_workspaces()
    },
    url: SYSTEM_LINKS.workspaces.to,
    icon: StackIcon,
    capability: AREA_CAPABILITY.MANAGE_WORKSPACE,
  },
  {
    get title(): string {
      return m.layout_menu_history()
    },
    icon: ClockCounterClockwiseIcon,
    items: HISTORY_ITEMS,
    privileged: true,
  },
]

// Builds the static menus from the user's resolved capabilities, not
// from the legacy role: a custom group with MANAGE_* unlocks the matching area.
//
// `master` (MASTER in the group closure) goes straight through, the same way as the
// backend `PermissionMiddleware`; without it the item vanishes from the sidebar while the
// endpoint keeps responding. It is master-only on purpose: ADMINISTRATOR only has
// MANAGE_USERS and MANAGE_MENU, and letting it through here would show areas the API
// refuses.
//
// `privileged` (MASTER/ADMINISTRATOR) is the ruler of the History submenu, which the
// backend protects with `RoleMiddleware`; no capability unlocks both
// screens, and MANAGE_SETTINGS would leave ADMINISTRATOR out of what the API accepts.
export const getStaticMenusByCapabilities = (
  capabilities: ReadonlyArray<string> | undefined,
  master: boolean,
  privileged: boolean,
): { before: MenuRoute; after: MenuRoute } => {
  const items: Array<MenuItem> = []
  for (const item of SYSTEM_ITEMS) {
    if (
      item.capability &&
      !master &&
      !hasAreaCapability(capabilities, item.capability)
    ) {
      continue
    }
    if (item.privileged && !privileged) continue
    if (item.masterOnly && !master) continue

    const {
      capability: _capability,
      privileged: _privileged,
      masterOnly: _masterOnly,
      ...menuItem
    } = item
    items.push(menuItem)
  }

  return {
    before: [],
    after: [
      { title: m.layout_menu_system(), items },
      {
        title: m.layout_menu_account(),
        items: [
          {
            title: m.layout_menu_profile(),
            url: SYSTEM_LINKS.profile.to,
            icon: UserIcon,
          },
        ],
      },
    ],
  }
}

/**
 * Menus in the order the bar draws them: `order`, and the name as tiebreak.
 * It was copied in four files, byte by byte.
 */
export function sortByPosition(
  menus: Array<AdministratorMenuShowResponse>,
  direction: 'asc' | 'desc' = 'asc',
): Array<AdministratorMenuShowResponse> {
  return [...menus].sort((a, b) => {
    const orderDiff = (a.order ?? 0) - (b.order ?? 0)
    if (orderDiff !== 0) {
      if (direction === 'asc') return orderDiff
      return -orderDiff
    }
    return a.name.localeCompare(b.name)
  })
}

/**
 * Label of each menu item type.
 *
 * It was copied in two files, and the `-table-menus.tsx` copy omitted
 * `EXTENSION_MODULE`; the `Record<string, string>` annotation it used was
 * exactly what kept the compiler from requiring the full map, so
 * those menus showed `N/A` in the Type column. The `as const` literal with the
 * union key makes the compiler complain about any new type.
 */
export const MENU_TYPE_LABELS = {
  [MENU_ITEM_TYPE.PAGE]: m.menus_type_label_page,
  [MENU_ITEM_TYPE.TABLE]: m.menus_type_label_table,
  [MENU_ITEM_TYPE.FORM]: m.menus_type_label_form,
  [MENU_ITEM_TYPE.EXTERNAL]: m.menus_type_label_external,
  [MENU_ITEM_TYPE.SEPARATOR]: m.menus_type_label_separator,
  [MENU_ITEM_TYPE.EXTENSION_MODULE]: m.menus_type_label_extension_module,
} as const satisfies Record<ValueOf<typeof MENU_ITEM_TYPE>, () => string>

/** Menus in tree order: each parent followed by its children, siblings by position. */
export function sortMenuDataByHierarchy(
  data: Array<AdministratorMenuShowResponse>,
  direction: 'asc' | 'desc' = 'asc',
): Array<AdministratorMenuShowResponse> {
  const childrenByParent = groupByParent(data)
  const ordered: Array<AdministratorMenuShowResponse> = []

  function appendChildren(parentId: string | null): void {
    const siblings = sortByPosition(
      childrenByParent.get(parentId) ?? [],
      direction,
    )

    for (const menu of siblings) {
      ordered.push(menu)
      appendChildren(menu._id)
    }
  }

  appendChildren(null)

  return ordered
}
