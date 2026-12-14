import {
  left,
  right,
  MENU_ITEM_TYPE,
  PERMISSION_TARGET,
} from '@lowcodejs/shared'
import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import HTTPException from '#exceptions/http.exception'
import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { MenuRepository } from '#repositories/menu/menu.repository'
import MenuService from '#services/menu/menu.service'
import PermissionService from '#services/permission/permission.service'
import { actorOf } from '#tests/actor-fixtures'
import { provide } from '#tests/di-fixtures'
import { menuServiceFor, seedMenu } from '#tests/menu-fixtures'
import type { MenuWorld } from '#tests/menu-fixtures'

import AdministratorMenuListUseCase from './list.use-case'

const PUBLIC = { kind: PERMISSION_TARGET.PUBLIC, group: null }
const NOBODY = { kind: PERMISSION_TARGET.NOBODY, group: null }

function setup(
  menus: MenuMemoryRepository,
  world: MenuWorld,
  readableTables: ReadonlyArray<string> = [],
): AdministratorMenuListUseCase {
  return configureServiceTest({
    service: AdministratorMenuListUseCase,
    mocks: [
      provide(MenuRepository, menus),
      provide(MenuService, menuServiceFor(world)),
      provide(PermissionService, {
        accessToTableId: async (input: { readonly tableId: string }) => {
          if (readableTables.includes(input.tableId)) return right(null)
          return left(
            HTTPException.Forbidden(
              'http.insufficient_permissions',
              'FORBIDDEN',
            ),
          )
        },
      }),
    ],
  })
}

describe('menus > list', () => {
  it('a privileged actor sees every live item, by position', async () => {
    const menus = new MenuMemoryRepository()
    await seedMenu(menus, { slug: 'b', order: 1, visibility: NOBODY })
    await seedMenu(menus, { slug: 'a', order: 0 })

    const result = await setup(menus, { privileged: true }).execute({
      actor: null,
      locale: 'pt-BR',
    })

    expect(result.isRight()).toBe(true)
    if (result.isRight())
      expect(result.value.map((menu) => menu.slug)).toEqual(['a', 'b'])
  })

  it('a hidden parent hides its subtree', async () => {
    const menus = new MenuMemoryRepository()
    const hidden = await seedMenu(menus, { slug: 'pai', visibility: NOBODY })
    await seedMenu(menus, { slug: 'filho', parent: hidden.id })
    await seedMenu(menus, { slug: 'solto', visibility: PUBLIC })

    const result = await setup(menus, {}).execute({
      actor: actorOf('user-1'),
      locale: 'pt-BR',
    })

    if (result.isRight())
      expect(result.value.map((menu) => menu.slug)).toEqual(['solto'])
  })

  it('a table item shows only to who can read the table', async () => {
    const menus = new MenuMemoryRepository()
    await seedMenu(menus, {
      slug: 'pedidos',
      type: MENU_ITEM_TYPE.TABLE,
      table: 'table-1',
    })
    await seedMenu(menus, {
      slug: 'secreta',
      type: MENU_ITEM_TYPE.TABLE,
      table: 'table-2',
    })

    const result = await setup(menus, {}, ['table-1']).execute({
      actor: actorOf('user-1'),
      locale: 'pt-BR',
    })

    if (result.isRight())
      expect(result.value.map((menu) => menu.slug)).toEqual(['pedidos'])
  })
})
