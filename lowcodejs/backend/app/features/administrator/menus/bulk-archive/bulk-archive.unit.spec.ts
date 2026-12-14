import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import { MENU_NOW, seedMenu } from '#tests/menu-fixtures'

import AdministratorMenuBulkArchiveUseCase from './bulk-archive.use-case'

describe('menus > bulk-trash', () => {
  it('cascades to the descendants and counts every item that went', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuBulkArchiveUseCase(
      menus,
      new DateFake(MENU_NOW),
      new I18nService(),
    )
    const root = await seedMenu(menus, { slug: 'raiz' })
    await seedMenu(menus, { slug: 'filho', parent: root.id })
    const other = await seedMenu(menus, { slug: 'outro' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      ids: [root.id, other.id],
    })

    expect(result.value).toEqual({ modified: 3 })
    expect(await menus.countMatching({ trashed: false })).toBe(0)
  })

  it('counts nothing for ids already in the trash', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuBulkArchiveUseCase(
      menus,
      new DateFake(MENU_NOW),
      new I18nService(),
    )
    const menu = await seedMenu(menus)
    await menus.trashSubtrees([menu.id], MENU_NOW)

    expect(
      (await useCase.execute({ locale: 'pt-BR', ids: [menu.id] })).value,
    ).toEqual({
      modified: 0,
    })
  })
})
