import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedMenu, seedTrashedMenu } from '#tests/menu-fixtures'

import AdministratorMenuPurgeUseCase from './purge.use-case'

describe('menus > empty-trash', () => {
  it('empties the trash but keeps parents of active children', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuPurgeUseCase(menus, new I18nService())
    await seedTrashedMenu(menus, { slug: 'a' })
    await seedTrashedMenu(menus, { slug: 'b' })
    const parent = await seedTrashedMenu(menus, { slug: 'pai' })
    await seedMenu(menus, { slug: 'filho', parent: parent.id })

    const result = await useCase.execute({ locale: 'pt-BR' })

    expect(result.value).toEqual({ deleted: 2 })
    expect(await menus.countMatching({ trashed: true })).toBe(1)
  })
})
