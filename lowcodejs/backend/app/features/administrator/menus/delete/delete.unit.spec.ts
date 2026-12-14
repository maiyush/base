import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedMenu, seedTrashedMenu } from '#tests/menu-fixtures'

import AdministratorMenuDeleteUseCase from './delete.use-case'

describe('menus > delete', () => {
  it('deletes a trashed item for good', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuDeleteUseCase(menus, new I18nService())
    const menu = await seedTrashedMenu(menus)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: menu.id })).isRight(),
    ).toBe(true)
    expect(await menus.detail(menu.id)).toBeNull()
  })

  it('answers 409 for a live item, without deleting it', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuDeleteUseCase(menus, new I18nService())
    const menu = await seedMenu(menus)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: menu.id })).value,
    ).toMatchObject({
      status: 409,
      code: 'MENU_NOT_ARCHIVED',
    })
    expect(await menus.detail(menu.id)).not.toBeNull()
  })

  it('answers 404 for an item that does not exist', async () => {
    const useCase = new AdministratorMenuDeleteUseCase(
      new MenuMemoryRepository(),
      new I18nService(),
    )

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: 'nao-existe' })).value,
    ).toMatchObject({
      status: 404,
      code: 'MENU_NOT_FOUND',
    })
  })

  it('answers 409 while an active child points to the item', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuDeleteUseCase(menus, new I18nService())
    const parent = await seedTrashedMenu(menus, { slug: 'pai' })
    await seedMenu(menus, { slug: 'filho', parent: parent.id })

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: parent.id })).value,
    ).toMatchObject({
      status: 409,
      code: 'MENU_HAS_CHILDREN',
    })
    expect(await menus.detail(parent.id)).not.toBeNull()
  })
})
