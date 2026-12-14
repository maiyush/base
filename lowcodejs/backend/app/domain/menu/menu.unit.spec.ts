import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import type { MenuCreateInput } from './menu.entity'
import { Menu } from './menu.entity'

function input(overrides: Partial<MenuCreateInput> = {}): MenuCreateInput {
  return {
    id: 'menu-1',
    name: 'Clientes',
    slug: 'clientes',
    type: MENU_ITEM_TYPE.PAGE,
    owner: 'user-1',
    order: 0,
    ...overrides,
  }
}

function born(overrides: Partial<MenuCreateInput> = {}): Menu {
  const created = Menu.create(input(overrides))
  if (created.isLeft()) throw new Error(created.value.code)
  return created.value
}

describe('Menu.create', () => {
  it('is born live, without links, with the given position', () => {
    const state = born({ order: 3 }).snapshot()

    expect(state).toMatchObject({
      id: 'menu-1',
      parent: null,
      table: null,
      extension: null,
      visibility: null,
      isInitial: false,
      trashed: false,
      trashedAt: null,
      order: 3,
    })
  })

  it('refuses a separator as initial page', () => {
    const created = Menu.create(
      input({ type: MENU_ITEM_TYPE.SEPARATOR, isInitial: true }),
    )

    expect(created.isLeft()).toBe(true)
    expect(created.value).toEqual({ code: 'MENU_SEPARATOR_CANNOT_BE_INITIAL' })
  })
})

describe('Menu.changeType', () => {
  it('refuses turning a separator with active children into an item', () => {
    const menu = born({ type: MENU_ITEM_TYPE.SEPARATOR })

    const changed = menu.changeType(MENU_ITEM_TYPE.PAGE, {
      hasActiveChildren: true,
    })

    expect(changed.value).toEqual({ code: 'MENU_SEPARATOR_HAS_CHILDREN' })
    expect(menu.type).toBe(MENU_ITEM_TYPE.SEPARATOR)
  })

  it('turns a separator without children into an item', () => {
    const menu = born({ type: MENU_ITEM_TYPE.SEPARATOR })

    const changed = menu.changeType(MENU_ITEM_TYPE.PAGE, {
      hasActiveChildren: false,
    })

    expect(changed.isRight()).toBe(true)
    expect(menu.type).toBe(MENU_ITEM_TYPE.PAGE)
  })

  it('drops the initial page when becoming a separator', () => {
    const menu = born({ isInitial: true })

    menu.changeType(MENU_ITEM_TYPE.SEPARATOR, { hasActiveChildren: false })

    expect(menu.snapshot().isInitial).toBe(false)
  })
})

describe('Menu.markInitial', () => {
  it('refuses a separator as initial page', () => {
    const menu = born({ type: MENU_ITEM_TYPE.SEPARATOR })

    expect(menu.markInitial(true).value).toEqual({
      code: 'MENU_SEPARATOR_CANNOT_BE_INITIAL',
    })
  })

  it('marks and unmarks an item', () => {
    const menu = born()

    menu.markInitial(true)
    expect(menu.snapshot().isInitial).toBe(true)
    menu.markInitial(false)
    expect(menu.snapshot().isInitial).toBe(false)
  })
})

describe('Menu.moveUnder', () => {
  it('refuses the item as its own parent', () => {
    const menu = born()

    expect(menu.moveUnder('menu-1', { descendantIds: [] }).value).toEqual({
      code: 'MENU_SELF_PARENT',
    })
  })

  it('refuses a descendant as parent', () => {
    const menu = born()

    const moved = menu.moveUnder('menu-3', {
      descendantIds: ['menu-2', 'menu-3'],
    })

    expect(moved.value).toEqual({ code: 'MENU_CIRCULAR_PARENT' })
    expect(menu.parent).toBeNull()
  })

  it('moves under another item and back to the root', () => {
    const menu = born()

    menu.moveUnder('menu-9', { descendantIds: [] })
    expect(menu.parent).toBe('menu-9')
    menu.moveUnder(null, { descendantIds: [] })
    expect(menu.parent).toBeNull()
  })
})

describe('Menu.closesCycle', () => {
  it('sees a cycle closed through stored parents', () => {
    // a -> b -> c, and c asks to go under a: c would climb to itself.
    const parentOf = new Map<string, string | null>([
      ['a', null],
      ['b', 'a'],
      ['c', 'b'],
    ])

    expect(Menu.closesCycle('a', 'c', parentOf)).toBe(true)
  })

  it('accepts a parent outside the subtree', () => {
    const parentOf = new Map<string, string | null>([
      ['a', null],
      ['b', 'a'],
      ['c', null],
    ])

    expect(Menu.closesCycle('b', 'c', parentOf)).toBe(false)
  })

  it('stops on a corrupt cycle above the item', () => {
    const parentOf = new Map<string, string | null>([
      ['x', 'y'],
      ['y', 'x'],
    ])

    expect(Menu.closesCycle('a', 'x', parentOf)).toBe(true)
  })
})

describe('Menu.assignDerivedUrl', () => {
  it('keeps the typed url when the type derives none', () => {
    const menu = born({ url: 'https://example.com' })

    menu.assignDerivedUrl(null)
    expect(menu.snapshot().url).toBe('https://example.com')
    menu.assignDerivedUrl('/pages/clientes')
    expect(menu.snapshot().url).toBe('/pages/clientes')
  })
})

describe('Menu trash lifecycle', () => {
  it('goes to the trash at the given instant', () => {
    const menu = born()
    const at = new Date('2026-10-16T12:00:00Z')

    expect(menu.sendToTrash(at).isRight()).toBe(true)

    expect(menu.snapshot()).toMatchObject({ trashed: true, trashedAt: at })
  })

  it('refuses going to the trash twice, keeping the first instant', () => {
    const menu = born()
    const at = new Date('2026-10-16T12:00:00Z')
    menu.sendToTrash(at)

    expect(menu.sendToTrash(new Date()).value).toEqual({
      code: 'MENU_ALREADY_TRASHED',
    })
    expect(menu.snapshot().trashedAt).toBe(at)
  })

  it('refuses coming back when it is not in the trash', () => {
    expect(
      born().restoreFromTrash({ slugTaken: false, parentTrashed: false }).value,
    ).toEqual({ code: 'MENU_NOT_TRASHED' })
  })

  it('refuses coming back over a live slug', () => {
    const menu = born()
    menu.sendToTrash(new Date())

    const restored = menu.restoreFromTrash({
      slugTaken: true,
      parentTrashed: false,
    })

    expect(restored.value).toEqual({ code: 'MENU_SLUG_TAKEN' })
    expect(menu.snapshot().trashed).toBe(true)
  })

  it('refuses coming back under a trashed parent', () => {
    const menu = born({ parent: 'menu-0' })
    menu.sendToTrash(new Date())

    expect(
      menu.restoreFromTrash({ slugTaken: false, parentTrashed: true }).value,
    ).toEqual({ code: 'MENU_PARENT_TRASHED' })
  })

  it('comes back when nothing blocks it', () => {
    const menu = born()
    menu.sendToTrash(new Date())

    const restored = menu.restoreFromTrash({
      slugTaken: false,
      parentTrashed: false,
    })

    expect(restored.isRight()).toBe(true)
    expect(menu.snapshot()).toMatchObject({ trashed: false, trashedAt: null })
  })

  it('refuses deletion with active children', () => {
    const trashed = born()
    trashed.sendToTrash(new Date())

    expect(trashed.ensureDeletable({ hasActiveChildren: true }).value).toEqual({
      code: 'MENU_HAS_ACTIVE_CHILDREN',
    })
    expect(
      trashed.ensureDeletable({ hasActiveChildren: false }).isRight(),
    ).toBe(true)
  })

  it('refuses deletion of a live item: the trash comes first', () => {
    expect(born().ensureDeletable({ hasActiveChildren: false }).value).toEqual({
      code: 'MENU_NOT_TRASHED',
    })
  })
})

describe('Menu.edit', () => {
  it('replaces only the fields it receives', () => {
    const menu = born({ icon: 'house', html: '<p>a</p>' })

    menu.edit({ name: 'Contatos', html: null })

    expect(menu.snapshot()).toMatchObject({
      name: 'Contatos',
      html: null,
      icon: 'house',
      slug: 'clientes',
    })
  })
})
