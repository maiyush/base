import * as React from 'react'

import { OptionCombobox, toOptions } from '#/components/common/option-combobox'
import { useSessionQuery } from '#/hooks/use-session'
import { menusAllQueryOptions } from '#/integrations/tanstack-query/queries/menu'
import { sortMenuDataByHierarchy } from '#/lib/menu/menu'
import { getDescendantIds, menuParentId } from '#/lib/menu/menu-ref'
import { m } from '#/paraglide/messages.js'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

type MenuComboboxProps = {
  /** Goes to the focusable input: it is the target of the label's `htmlFor`. */
  readonly id?: string
  readonly value?: string
  readonly onValueChange?: (value: string) => void
  readonly placeholder?: string
  readonly className?: string
  readonly disabled?: boolean
  readonly excludeId?: string
}

/** The names of the menu ancestors, from the root to the parent. */
function getAncestorNames(
  menu: AdministratorMenuShowResponse,
  menuMap: ReadonlyMap<string, AdministratorMenuShowResponse>,
): Array<string> {
  const parts: Array<string> = []
  let current = menu

  while (current.parent) {
    const parentId = menuParentId(current)
    if (!parentId) break
    const parentMenu = menuMap.get(parentId)
    if (!parentMenu) break
    parts.unshift(parentMenu.name)
    current = parentMenu
  }

  return parts
}

export function MenuCombobox({
  id,
  value = '',
  onValueChange,
  placeholder = m.kit_menu_combobox_select_parent_menu(),
  className,
  disabled = false,
  excludeId,
}: MenuComboboxProps): React.JSX.Element {
  const { data: menus, status } = useSessionQuery(menusAllQueryOptions())

  const menuMap = new Map((menus ?? []).map((menu) => [menu._id, menu]))

  function computeExcludedIds(): Set<string> {
    if (!menus || !excludeId) return new Set<string>()
    const descendants = getDescendantIds(menus, excludeId)
    descendants.add(excludeId)
    return descendants
  }
  const excludedIds = computeExcludedIds()

  function computeAvailableMenus(): Array<AdministratorMenuShowResponse> {
    if (!menus) return []

    const filteredMenus = menus.filter((menu) => {
      if (excludedIds.has(menu._id)) return false
      return true
    })

    return sortMenuDataByHierarchy(filteredMenus)
  }
  const availableMenus = computeAvailableMenus()

  const options = toOptions(availableMenus, (menu) => {
    const ancestors = getAncestorNames(menu, menuMap)
    let description = ancestors.join(' > ')
    if (ancestors.length === 0) description = `${menu.slug} • ${menu.type}`
    return {
      value: menu._id,
      label: menu.name,
      description,
      depth: ancestors.length,
    }
  })

  return (
    <OptionCombobox
      slot="menu-combobox"
      id={id}
      options={options}
      status={status}
      value={value}
      onValueChange={(option) => {
        onValueChange?.(option?.value ?? '')
      }}
      placeholder={placeholder}
      emptyText={m.kit_menu_combobox_no_menu_found_try_another()}
      className={className}
      disabled={disabled}
    />
  )
}
