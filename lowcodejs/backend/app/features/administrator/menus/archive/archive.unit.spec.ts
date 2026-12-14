import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import { DateFake } from '#services/date/date.fake'
import I18nService from '#services/i18n/i18n.service'
import { MENU_NOW, seedMenu } from '#tests/menu-fixtures'

import AdministratorMenuArchiveUseCase from './archive.use-case'

describe('menus > send-to-trash', () => {
  it('sends the item and its whole subtree to the trash', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuArchiveUseCase(
      menus,
      new DateFake(MENU_NOW),
      new I18nService(),
    )
    const root = await seedMenu(menus, { slug: 'raiz' })
    const child = await seedMenu(menus, { slug: 'filho', parent: root.id })
    const grandchild = await seedMenu(menus, { slug: 'neto', parent: child.id })

    const result = await useCase.execute({ locale: 'pt-BR', _id: root.id })

    expect(result.isRight()).toBe(true)
    for (const id of [root.id, child.id, grandchild.id])
      expect(await menus.detail(id)).toMatchObject({
        trashed: true,
        trashedAt: MENU_NOW,
      })
  })

  it('answers 409 for an item already in the trash', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuArchiveUseCase(
      menus,
      new DateFake(MENU_NOW),
      new I18nService(),
    )
    const menu = await seedMenu(menus)
    await menus.trashSubtrees([menu.id], MENU_NOW)

    const result = await useCase.execute({ locale: 'pt-BR', _id: menu.id })

    expect(result.value).toMatchObject({
      status: 409,
      code: 'MENU_ALREADY_ARCHIVED',
    })
  })

  it('answers 404 for an item that does not exist', async () => {
    const useCase = new AdministratorMenuArchiveUseCase(
      new MenuMemoryRepository(),
      new DateFake(MENU_NOW),
      new I18nService(),
    )

    const result = await useCase.execute({ locale: 'pt-BR', _id: 'nao-existe' })

    expect(result.value).toMatchObject({ status: 404, code: 'MENU_NOT_FOUND' })
  })
})
