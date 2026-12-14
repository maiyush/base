import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { Origins } from '#core/origin'
import type { Menu } from '#domain/menu/menu.entity'
import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import { menuServiceFor, seedMenu } from '#tests/menu-fixtures'
import type { MenuWorld } from '#tests/menu-fixtures'

import AdministratorMenuCreateUseCase from './create.use-case'

type Body = Parameters<AdministratorMenuCreateUseCase['execute']>[0]

function setup(
  world: MenuWorld = {},
  menus: MenuMemoryRepository = new MenuMemoryRepository(),
): {
  readonly menus: MenuMemoryRepository
  readonly useCase: AdministratorMenuCreateUseCase
} {
  return {
    menus,
    useCase: new AdministratorMenuCreateUseCase(
      menus,
      menuServiceFor(world),
      new MemoryUnitOfWork(),
      new I18nService(),
    ),
  }
}

function body(overrides: Partial<Body> = {}): Body {
  return {
    name: 'Clientes',
    type: MENU_ITEM_TYPE.PAGE,
    parent: null,
    html: '<p>oi</p>',
    actor: actorOf('user-1'),
    ...overrides,
  }
}

describe('menus > create', () => {
  it('creates the item last among its siblings, owned by the actor', async () => {
    const { menus, useCase } = setup()
    await seedMenu(menus, { name: 'A', slug: 'a', order: 0 })

    const result = await useCase.execute(body())

    expect(result.isRight()).toBe(true)
    const [created] = await menus.listMatching(
      { trashed: false, search: 'Clientes' },
      'asc',
    )
    expect(created).toMatchObject({
      slug: 'clientes',
      owner: 'user-1',
      order: 1,
      url: '/pages/clientes',
    })
  })

  it('suffixes the slug with the parent and shifts the siblings from the position', async () => {
    const { menus, useCase } = setup()
    const parent = await seedMenu(menus, { name: 'Vendas', slug: 'vendas' })
    const first = await seedMenu(menus, {
      slug: 'a',
      parent: parent.id,
      order: 0,
    })
    const second = await seedMenu(menus, {
      slug: 'b',
      parent: parent.id,
      order: 1,
    })

    await useCase.execute(body({ parent: parent.id, order: 1 }))

    const children = await menus.listActiveChildren(parent.id)
    expect(children.map((child) => [child.slug, child.order])).toEqual([
      [first.slug, 0],
      ['clientes-vendas', 1],
      [second.slug, 2],
    ])
  })

  it('moves the siblings back when the insert after the shift throws', async () => {
    const { menus, useCase } = setup(
      {},
      new (class extends MenuMemoryRepository {
        override async create(menu: Menu): Promise<void> {
          if (menu.name === 'Clientes') throw new Error('insert failed')
          return super.create(menu)
        }
      })(),
    )
    await seedMenu(menus, { name: 'A', slug: 'a', order: 0 })
    await seedMenu(menus, { name: 'B', slug: 'b', order: 1 })
    await seedMenu(menus, { name: 'C', slug: 'c', order: 2 })

    const result = await useCase.execute(body({ order: 1 }))

    expect(result.value).toMatchObject({
      status: 500,
      code: 'ADMINISTRATOR_MENU_CREATE_ERROR',
    })
    const after = await menus.listActiveChildren(null)
    expect(after.map((item) => [item.name, item.order])).toEqual([
      ['A', 0],
      ['B', 1],
      ['C', 2],
    ])
  })

  it('answers 404 for a missing parent and writes nothing', async () => {
    const { menus, useCase } = setup()

    const result = await useCase.execute(
      body({ parent: '0000000000000000000000ff' }),
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'PARENT_MENU_NOT_FOUND',
    })
    expect(await menus.countMatching({ trashed: false })).toBe(0)
  })

  it('answers 409 when a live item holds the slug', async () => {
    const { menus, useCase } = setup()
    await seedMenu(menus, { name: 'Clientes', slug: 'clientes' })

    const result = await useCase.execute(body())

    expect(result.value).toMatchObject({
      status: 409,
      code: 'MENU_ALREADY_EXISTS',
    })
    expect(await menus.countMatching({ trashed: false })).toBe(1)
  })

  it('answers 400 for a separator as initial page', async () => {
    const { menus, useCase } = setup()

    const result = await useCase.execute(
      body({ type: MENU_ITEM_TYPE.SEPARATOR, isInitial: true }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_PARAMETERS',
    })
    expect(await menus.countMatching({ trashed: false })).toBe(0)
  })

  it('derives the url of a table item from the linked table', async () => {
    const { menus, useCase } = setup({
      tables: [{ _id: 'table-1', slug: 'pedidos' }],
    })

    await useCase.execute(
      body({ type: MENU_ITEM_TYPE.FORM, table: 'table-1', html: null }),
    )

    const [created] = await menus.listActiveView()
    expect(created?.url).toBe('/tables/pedidos/row/create')
  })

  it('refuses a table item whose table is gone', async () => {
    const { menus, useCase } = setup()

    const result = await useCase.execute(
      body({ type: MENU_ITEM_TYPE.TABLE, table: 'table-x', html: null }),
    )

    expect(result.value).toMatchObject({
      status: 404,
      code: 'TABLE_NOT_FOUND',
    })
    expect(await menus.countMatching({ trashed: false })).toBe(0)
  })

  it('refuses an inactive extension module', async () => {
    const { useCase } = setup({
      modules: [{ pkg: 'apps', extensionId: 'passwords', active: false }],
    })

    const result = await useCase.execute(
      body({
        type: MENU_ITEM_TYPE.EXTENSION_MODULE,
        html: null,
        extension: { pkg: 'apps', extensionId: 'passwords' },
      }),
    )

    expect(result.value).toMatchObject({
      status: 400,
      code: 'EXTENSION_NOT_ACTIVE',
    })
  })

  it('a new initial page takes the place of the old one', async () => {
    const { menus, useCase } = setup()
    const old = await seedMenu(menus, { slug: 'home', isInitial: true })

    await useCase.execute(body({ isInitial: true }))

    expect((await menus.detail(old.id))?.isInitial).toBe(false)
    const [created] = await menus.listMatching(
      { trashed: false, search: 'Clientes' },
      'asc',
    )
    expect(created?.isInitial).toBe(true)
  })

  // The icon becomes an `<img src>` in everyone's sidebar: an address of another host made
  // each user's browser fetch the host chosen by whoever edits the menu.
  it('refuses an icon outside the storage of this installation', async () => {
    const { useCase } = setup()

    const result = await useCase.execute(
      body({ icon: 'https://rastreio.example/storage/pixel.png' }),
    )

    expect(result.isLeft()).toBe(true)
    if (result.isLeft()) {
      expect(result.value.status).toBe(400)
      expect(result.value.code).toBe('INVALID_PARAMETERS')
    }
  })

  it('keeps an icon from the storage of this installation', async () => {
    const { useCase } = setup()

    const result = await useCase.execute(
      body({ icon: `${Origins.serverUrl()}/storage/a1b2c3.webp` }),
    )

    expect(result.isRight()).toBe(true)
  })
})
