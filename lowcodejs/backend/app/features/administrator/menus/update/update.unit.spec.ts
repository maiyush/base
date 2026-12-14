import { MENU_ITEM_TYPE } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { MemoryUnitOfWork } from '#repositories/unit-of-work/unit-of-work.memory'
import I18nService from '#services/i18n/i18n.service'
import { menuServiceFor, seedMenu } from '#tests/menu-fixtures'

import AdministratorMenuUpdateUseCase from './update.use-case'

function setup(menus: MenuMemoryRepository = new MenuMemoryRepository()): {
  readonly menus: MenuMemoryRepository
  readonly useCase: AdministratorMenuUpdateUseCase
} {
  return {
    menus,
    useCase: new AdministratorMenuUpdateUseCase(
      menus,
      menuServiceFor({ tables: [{ _id: 'table-1', slug: 'pedidos' }] }),
      new MemoryUnitOfWork(),
      new I18nService(),
    ),
  }
}

describe('menus > update', () => {
  it('renames without touching the slug, the public address of the page', async () => {
    const { menus, useCase } = setup()
    const menu = await seedMenu(menus, { name: 'Clientes', slug: 'clientes' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: menu.id,
      name: 'Contatos',
    })

    expect(result.isRight()).toBe(true)
    expect(await menus.detail(menu.id)).toMatchObject({
      name: 'Contatos',
      slug: 'clientes',
    })
  })

  it('answers 404 for a trashed or missing item', async () => {
    const { useCase } = setup()

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: '0000000000000000000000ff',
      name: 'x',
    })

    expect(result.value).toMatchObject({ status: 404, code: 'MENU_NOT_FOUND' })
  })

  it('answers 409 when a separator with active children changes type', async () => {
    const { menus, useCase } = setup()
    const separator = await seedMenu(menus, {
      slug: 'grupo',
      type: MENU_ITEM_TYPE.SEPARATOR,
    })
    await seedMenu(menus, { slug: 'filho', parent: separator.id })

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: separator.id,
      type: MENU_ITEM_TYPE.PAGE,
      html: '<p>x</p>',
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'SEPARATOR_HAS_CHILDREN',
    })
    expect((await menus.detail(separator.id))?.type).toBe(
      MENU_ITEM_TYPE.SEPARATOR,
    )
  })

  it('answers 400 when the new parent is a descendant', async () => {
    const { menus, useCase } = setup()
    const root = await seedMenu(menus, { slug: 'raiz' })
    const child = await seedMenu(menus, { slug: 'filho', parent: root.id })

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: root.id,
      parent: child.id,
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'CIRCULAR_REFERENCE',
    })
    expect((await menus.detail(root.id))?.parent).toBeNull()
  })

  it('moving under a parent suffixes the slug and goes last there', async () => {
    const { menus, useCase } = setup()
    const parent = await seedMenu(menus, { slug: 'vendas', name: 'Vendas' })
    await seedMenu(menus, { slug: 'a', parent: parent.id, order: 0 })
    const menu = await seedMenu(menus, { name: 'Clientes', slug: 'clientes' })

    await useCase.execute({ locale: 'pt-BR', _id: menu.id, parent: parent.id })

    expect(await menus.detail(menu.id)).toMatchObject({
      parent: parent.id,
      slug: 'clientes-vendas',
      order: 1,
    })
  })

  it('answers 409 when the slug under the new parent is taken', async () => {
    const { menus, useCase } = setup()
    const parent = await seedMenu(menus, { slug: 'vendas', name: 'Vendas' })
    await seedMenu(menus, { slug: 'clientes-vendas', parent: parent.id })
    const menu = await seedMenu(menus, { name: 'Clientes', slug: 'clientes' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: menu.id,
      parent: parent.id,
    })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'MENU_ALREADY_EXISTS',
    })
    expect((await menus.detail(menu.id))?.parent).toBeNull()
  })

  it('re-derives the url when only the linked table changes', async () => {
    const { menus, useCase } = setup()
    const menu = await seedMenu(menus, {
      slug: 'pedidos',
      type: MENU_ITEM_TYPE.TABLE,
      table: 'table-0',
      url: '/tables/antiga',
    })

    await useCase.execute({ locale: 'pt-BR', _id: menu.id, table: 'table-1' })

    expect((await menus.detail(menu.id))?.url).toBe('/tables/pedidos')
  })

  it('a separator stops being the initial page', async () => {
    const { menus, useCase } = setup()
    const menu = await seedMenu(menus, { slug: 'home', isInitial: true })

    await useCase.execute({
      locale: 'pt-BR',
      _id: menu.id,
      type: MENU_ITEM_TYPE.SEPARATOR,
    })

    expect((await menus.detail(menu.id))?.isInitial).toBe(false)
  })

  it('reorders the siblings around the new position', async () => {
    const { menus, useCase } = setup()
    const a = await seedMenu(menus, { slug: 'a', order: 0 })
    const b = await seedMenu(menus, { slug: 'b', order: 1 })
    const c = await seedMenu(menus, { slug: 'c', order: 2 })

    await useCase.execute({ locale: 'pt-BR', _id: c.id, order: 0 })

    const order = (await menus.listActiveChildren(null)).map((item) => item.id)
    expect(order).toEqual([c.id, a.id, b.id])
  })

  it('puts the item and its siblings back when renumbering the siblings throws', async () => {
    const { menus, useCase } = setup(
      new (class extends MenuMemoryRepository {
        private failed = false

        override async place(
          placements: Parameters<MenuMemoryRepository['place']>[0],
        ): Promise<void> {
          if (this.failed) return super.place(placements)
          this.failed = true
          // Half the renumbering lands before the failure; the undo goes through.
          await super.place(placements.slice(0, 1))
          throw new Error('renumber failed')
        }
      })(),
    )
    const a = await seedMenu(menus, { name: 'A', slug: 'a', order: 0 })
    const b = await seedMenu(menus, { name: 'B', slug: 'b', order: 1 })
    const c = await seedMenu(menus, { name: 'C', slug: 'c', order: 2 })

    const result = await useCase.execute({
      locale: 'pt-BR',
      _id: c.id,
      name: 'Movido',
      order: 0,
    })

    expect(result.value).toMatchObject({
      status: 500,
      code: 'ADMINISTRATOR_MENU_UPDATE_ERROR',
    })
    const after = await menus.listActiveChildren(null)
    expect(after.map((item) => [item.id, item.name, item.order])).toEqual([
      [a.id, 'A', 0],
      [b.id, 'B', 1],
      [c.id, 'C', 2],
    ])
  })
})
