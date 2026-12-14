import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedMenu, seedTrashedMenu } from '#tests/menu-fixtures'

import AdministratorMenuBulkUnarchiveUseCase from './bulk-unarchive.use-case'

describe('menus > bulk-restore', () => {
  it('restores a parent and its child in the same batch', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuBulkUnarchiveUseCase(
      menus,
      new I18nService(),
    )
    const parent = await seedMenu(menus, { slug: 'pai' })
    const child = await seedMenu(menus, { slug: 'filho', parent: parent.id })
    await menus.trashSubtrees([parent.id], new Date())

    const result = await useCase.execute({
      locale: 'pt-BR',
      ids: [parent.id, child.id],
    })

    expect(result.value).toEqual({ modified: 2 })
    expect(await menus.countMatching({ trashed: true })).toBe(0)
  })

  it('skips silently what cannot come back', async () => {
    const menus = new MenuMemoryRepository()
    const useCase = new AdministratorMenuBulkUnarchiveUseCase(
      menus,
      new I18nService(),
    )
    const first = await seedTrashedMenu(menus, { slug: 'igual' })
    const second = await seedTrashedMenu(menus, { slug: 'igual' })
    const taken = await seedTrashedMenu(menus, { slug: 'vivo' })
    await seedMenu(menus, { slug: 'vivo' })

    const result = await useCase.execute({
      locale: 'pt-BR',
      ids: [first.id, second.id, taken.id],
    })

    // Two trashed items with one slug: only the first comes back.
    expect(result.value).toEqual({ modified: 1 })
    expect((await menus.detail(first.id))?.trashed).toBe(false)
    expect((await menus.detail(second.id))?.trashed).toBe(true)
    expect((await menus.detail(taken.id))?.trashed).toBe(true)
  })
})
