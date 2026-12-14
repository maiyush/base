import { configureServiceTest } from 'fastify-decorators/testing'
import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { MenuRepository } from '#repositories/menu/menu.repository'
import { TableMemoryRepository } from '#repositories/table/table.memory.repository'
import { TableRepository } from '#repositories/table/table.repository'
import { provide } from '#tests/di-fixtures'
import { seedMenu, seedTrashedMenu } from '#tests/menu-fixtures'

import AdministratorMenuShowUseCase from './show.use-case'

function setup(menus: MenuMemoryRepository): AdministratorMenuShowUseCase {
  return configureServiceTest({
    service: AdministratorMenuShowUseCase,
    mocks: [
      provide(MenuRepository, menus),
      provide(TableRepository, new TableMemoryRepository()),
    ],
  })
}

describe('menus > show', () => {
  it('brings the parent as a reference and the live children', async () => {
    const menus = new MenuMemoryRepository()
    const parent = await seedMenu(menus, { name: 'Vendas', slug: 'vendas' })
    const menu = await seedMenu(menus, { slug: 'clientes', parent: parent.id })
    await seedMenu(menus, { slug: 'vivo', parent: menu.id })
    await seedTrashedMenu(menus, { slug: 'lixo', parent: menu.id })

    const result = await setup(menus).execute({ locale: 'pt-BR', _id: menu.id })

    expect(result.value).toMatchObject({
      slug: 'clientes',
      parent: { _id: parent.id, name: 'Vendas', slug: 'vendas' },
      table: null,
    })
    if (result.isRight())
      expect(result.value.children.map((child) => child.slug)).toEqual(['vivo'])
  })

  it('opens a trashed item, to offer restore or delete', async () => {
    const menus = new MenuMemoryRepository()
    const menu = await seedTrashedMenu(menus)

    expect(
      (await setup(menus).execute({ locale: 'pt-BR', _id: menu.id })).value,
    ).toMatchObject({
      trashed: true,
    })
  })

  it('answers 404 for a missing item', async () => {
    const menus = new MenuMemoryRepository()

    expect(
      (
        await setup(menus).execute({
          locale: 'pt-BR',
          _id: '0000000000000000000000ff',
        })
      ).value,
    ).toMatchObject({ status: 404, code: 'MENU_NOT_FOUND' })
  })
})
