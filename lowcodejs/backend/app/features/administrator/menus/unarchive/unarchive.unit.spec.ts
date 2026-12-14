import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedMenu, seedTrashedMenu } from '#tests/menu-fixtures'

import AdministratorMenuUnarchiveUseCase from './unarchive.use-case'

function setup(): {
  readonly menus: MenuMemoryRepository
  readonly useCase: AdministratorMenuUnarchiveUseCase
} {
  const menus = new MenuMemoryRepository()
  return {
    menus,
    useCase: new AdministratorMenuUnarchiveUseCase(menus, new I18nService()),
  }
}

describe('menus > remove-from-trash', () => {
  it('brings the item back', async () => {
    const { menus, useCase } = setup()
    const menu = await seedTrashedMenu(menus)

    const result = await useCase.execute({ locale: 'pt-BR', _id: menu.id })

    expect(result.isRight()).toBe(true)
    expect(await menus.detail(menu.id)).toMatchObject({
      trashed: false,
      trashedAt: null,
    })
  })

  it('answers 409 for an item that is not in the trash', async () => {
    const { menus, useCase } = setup()
    const menu = await seedMenu(menus)

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: menu.id })).value,
    ).toMatchObject({
      status: 409,
      code: 'MENU_NOT_ARCHIVED',
    })
  })

  it('answers 404 for an item that does not exist', async () => {
    const { useCase } = setup()

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: 'nao-existe' })).value,
    ).toMatchObject({
      status: 404,
      code: 'MENU_NOT_FOUND',
    })
  })

  it('answers 409 when a live item took the slug', async () => {
    const { menus, useCase } = setup()
    const menu = await seedTrashedMenu(menus, { slug: 'clientes' })
    await seedMenu(menus, { slug: 'clientes' })

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: menu.id })).value,
    ).toMatchObject({
      status: 409,
      code: 'MENU_ALREADY_EXISTS',
    })
    expect((await menus.detail(menu.id))?.trashed).toBe(true)
  })

  it('answers 409 while the parent is in the trash', async () => {
    const { menus, useCase } = setup()
    const parent = await seedMenu(menus, { slug: 'pai' })
    const child = await seedMenu(menus, { slug: 'filho', parent: parent.id })
    await menus.trashSubtrees([parent.id], new Date())

    expect(
      (await useCase.execute({ locale: 'pt-BR', _id: child.id })).value,
    ).toMatchObject({
      status: 409,
      code: 'PARENT_MENU_TRASHED',
    })
  })
})
