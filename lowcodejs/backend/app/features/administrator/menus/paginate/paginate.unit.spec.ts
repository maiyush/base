import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedMenu, seedTrashedMenu } from '#tests/menu-fixtures'

import AdministratorMenuPaginateUseCase from './paginate.use-case'

type Query = Parameters<AdministratorMenuPaginateUseCase['execute']>[0]

function query(overrides: Partial<Query> = {}): Query {
  return { locale: 'pt-BR', page: 1, perPage: 10, ...overrides }
}

describe('menus > paginated', () => {
  it('lists the hierarchy flattened, children right after the parent', async () => {
    const menus = new MenuMemoryRepository()
    const a = await seedMenu(menus, { slug: 'a', order: 0 })
    await seedMenu(menus, { slug: 'b', order: 1 })
    await seedMenu(menus, { slug: 'a1', parent: a.id, order: 0 })

    const result = await new AdministratorMenuPaginateUseCase(
      menus,
      new I18nService(),
    ).execute(query())

    if (result.isRight()) {
      expect(result.value.data.map((menu) => menu.slug)).toEqual([
        'a',
        'a1',
        'b',
      ])
      expect(result.value.meta.total).toBe(3)
    }
  })

  it('sorts by a column and pages, leaving the trash out', async () => {
    const menus = new MenuMemoryRepository()
    await seedMenu(menus, { name: 'Beta', slug: 'beta' })
    await seedMenu(menus, { name: 'Alfa', slug: 'alfa' })
    await seedMenu(menus, { name: 'Gama', slug: 'gama' })
    await seedTrashedMenu(menus, { name: 'Delta', slug: 'delta' })

    const result = await new AdministratorMenuPaginateUseCase(
      menus,
      new I18nService(),
    ).execute(query({ 'order-name': 'asc', perPage: 2, page: 2 }))

    if (result.isRight()) {
      expect(result.value.data.map((menu) => menu.slug)).toEqual(['gama'])
      expect(result.value.meta.total).toBe(3)
    }
  })

  it('searches name or slug', async () => {
    const menus = new MenuMemoryRepository()
    await seedMenu(menus, { name: 'Clientes', slug: 'clientes' })
    await seedMenu(menus, { name: 'Pedidos', slug: 'pedidos' })

    const result = await new AdministratorMenuPaginateUseCase(
      menus,
      new I18nService(),
    ).execute(query({ search: 'clien' }))

    if (result.isRight())
      expect(result.value.data.map((menu) => menu.slug)).toEqual(['clientes'])
  })
})
