import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import type { Menu, Merge } from '@lowcodejs/shared'
import type { Document } from 'mongodb'
import supertest from 'supertest'
import { expect } from 'vitest'

import { kernel } from '#start/kernel'
import { stores } from '#tests/stores-fixtures'

/** The "Dashboard" page of the menu specs; `overrides` swaps what the case asks for. */
export async function seedMenu(overrides: Document = {}): Promise<Menu> {
  return stores.menus.create({
    name: 'Dashboard',
    slug: 'dashboard',
    type: MENU_ITEM_TYPE.PAGE,
    html: '<h1>Dashboard</h1>',
    parent: null,
    table: null,
    url: null,
    ...overrides,
  })
}

/**
 * A trashed parent with an active child: the fixture of the three deletion doors
 * (delete, bulk-delete, empty-trash), which must not delete the parent.
 */
export async function seedTrashedParentWithChild(): Promise<{
  parent: Menu
  child: Menu
}> {
  const parent = await stores.menus.create({
    name: 'Pai',
    slug: 'pai',
    type: MENU_ITEM_TYPE.PAGE,
    trashed: true,
    trashedAt: new Date(),
  })
  const child = await stores.menus.create({
    name: 'Filho',
    slug: 'filho',
    type: MENU_ITEM_TYPE.PAGE,
    parent: parent._id,
  })
  return { parent, child }
}

/** Open visibility: an item without it stays hidden from whoever is not privileged. */
export const PUBLIC_MENU_VISIBILITY = { kind: 'PUBLIC', group: null }

/** Creates the item through the route (`POST /menu`), visible to everyone, and returns the body. */
export async function createMenu(
  cookies: string[],
  body: Record<string, unknown>,
): Promise<Merge<Record<string, unknown>, { _id: string; slug: string }>> {
  const created = await supertest(kernel.server)
    .post('/menu')
    .set('Cookie', cookies)
    .send({ visibility: PUBLIC_MENU_VISIBILITY, ...body })
  expect(created.statusCode, JSON.stringify(body)).toBe(201)
  return created.body
}

export type CreatedMenu = Awaited<ReturnType<typeof createMenu>>

/** A SEPARATOR parent with an EXTERNAL child, through the route. */
export async function createMenuTree(
  cookies: string[],
  prefix: string,
): Promise<{ parent: CreatedMenu; child: CreatedMenu }> {
  const parent = await createMenu(cookies, {
    name: `${prefix} Pai`,
    type: 'SEPARATOR',
  })
  const child = await createMenu(cookies, {
    name: `${prefix} Filho`,
    type: 'EXTERNAL',
    url: '/k',
    parent: parent._id,
  })
  return { parent, child }
}
