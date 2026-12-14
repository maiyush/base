import { describe, expect, it } from 'vitest'

import { AREA_CAPABILITY } from '../entity'
import { makeMenu } from '../test-factories'
import {
  getStaticMenusByCapabilities,
  sortByPosition,
  sortMenuDataByHierarchy,
} from './menu'

function systemTitles(
  capabilities: ReadonlyArray<string> | undefined,
  master: boolean,
  privileged: boolean,
): Array<string> {
  const { after } = getStaticMenusByCapabilities(
    capabilities,
    master,
    privileged,
  )
  return (after[0]?.items ?? []).map((item) => item.title)
}

describe('getStaticMenusByCapabilities', () => {
  it('keeps the system destinations as plain paths for the sidebar', () => {
    const { after } = getStaticMenusByCapabilities(undefined, true, true)
    const urls = after.flatMap((group) =>
      group.items.flatMap((item) => [
        item.url,
        ...(item.items ?? []).map((child) => child.url),
      ]),
    )
    expect(urls).toEqual(
      expect.arrayContaining(['/tables', '/settings', '/logs', '/profile']),
    )
  })

  it('shows only the uncapped items to a user without capabilities', () => {
    expect(systemTitles([], false, false)).toEqual(['Tabelas'])
  })

  it('opens an area by its capability, not by the legacy role', () => {
    expect(systemTitles([AREA_CAPABILITY.MANAGE_USERS], false, false)).toEqual([
      'Tabelas',
      'Usuários',
    ])
  })

  it('lets MASTER through every capability, like the backend middleware', () => {
    expect(systemTitles(undefined, true, false)).toContain('Ambientes')
  })

  it('shows History only to MASTER or ADMINISTRATOR', () => {
    expect(systemTitles([], false, false)).not.toContain('Histórico')
    expect(systemTitles([], false, true)).toContain('Histórico')
  })

  it('shows the user metadata area to the MASTER only', () => {
    expect(systemTitles(undefined, true, true)).toContain(
      'Metadados do usuário',
    )
    // ADMINISTRATOR has MANAGE_USERS and MANAGE_MENU, but the backend refuses the route.
    expect(
      systemTitles(
        [AREA_CAPABILITY.MANAGE_USERS, AREA_CAPABILITY.MANAGE_MENU],
        false,
        true,
      ),
    ).not.toContain('Metadados do usuário')
  })

  it('never leaks the gating fields into the menu item', () => {
    const { after } = getStaticMenusByCapabilities(undefined, true, true)
    for (const item of after[0]?.items ?? []) {
      expect(item).not.toHaveProperty('capability')
      expect(item).not.toHaveProperty('privileged')
    }
    expect(after[1]?.items.map((item) => item.title)).toEqual(['Perfil'])
  })
})

describe('menu ordering', () => {
  it('sorts by order, then by name, in both directions', () => {
    const menus = [
      makeMenu({ _id: 'b', name: 'B', order: 1 }),
      makeMenu({ _id: 'a', name: 'A', order: 1 }),
      makeMenu({ _id: 'z', name: 'Z', order: 0 }),
    ]

    expect(sortByPosition(menus).map((menu) => menu._id)).toEqual([
      'z',
      'a',
      'b',
    ])
    expect(sortByPosition(menus, 'desc').map((menu) => menu._id)).toEqual([
      'a',
      'b',
      'z',
    ])
  })

  it('places each parent right before its sorted children', () => {
    const menus = [
      makeMenu({ _id: 'child-2', parent: 'root', order: 2 }),
      makeMenu({ _id: 'other', order: 1 }),
      makeMenu({ _id: 'root', order: 0 }),
      makeMenu({ _id: 'child-1', parent: 'root', order: 1 }),
    ]

    expect(sortMenuDataByHierarchy(menus).map((menu) => menu._id)).toEqual([
      'root',
      'child-1',
      'child-2',
      'other',
    ])
  })
})
