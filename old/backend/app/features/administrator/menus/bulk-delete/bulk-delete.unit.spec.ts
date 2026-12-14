import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedMenu, seedTrashedMenu } from '#tests/menu-fixtures'

import AdministratorMenuBulkDeleteUseCase from './bulk-delete.use-case'

describe('menus > bulk-delete', () => {
  it('deletes only trashed items without active children', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuBulkDeleteUseCase(
      menus,
      new I18nService(),
    )
    const free = await seedTrashedMenu(menus, { slug: 'livre' })
    const parent = await seedTrashedMenu(menus, { slug: 'pai' })
    await seedMenu(menus, { slug: 'filho', parent: parent.id })
    const live = await seedMenu(menus, { slug: 'vivo' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      ids: [free.id, parent.id, live.id],
    })

    expect(result.value).toEqual({ deleted: 1 })
    expect(await menus.detail(free.id)).toBeNull()
    expect(await menus.detail(parent.id)).not.toBeNull()
    expect(await menus.detail(live.id)).not.toBeNull()
  })
})
