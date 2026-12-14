import { AdministratorMenuReorderValidator } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { BULK_IDS_MAX } from '#core/validator'
import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { seedMenu } from '#tests/menu-fixtures'

import AdministratorMenuReorderUseCase from './reorder.use-case'

describe('menus > reorder', () => {
  it('writes the positions of siblings', async () => {
    const menus = new MenuMemoryRepository()
    const a = await seedMenu(menus, { slug: 'a', order: 0 })
    const b = await seedMenu(menus, { slug: 'b', order: 1 })

    const result = await new AdministratorMenuReorderUseCase(
      menus,
      new I18nService(),
    ).execute({
      locale: 'pt-BR',
      items: [
        { _id: a.id, order: 1 },
        { _id: b.id, order: 0 },
      ],
    })

    expect(result.isRight()).toBe(true)
    expect((await menus.listActiveChildren(null)).map((m) => m.id)).toEqual([
      b.id,
      a.id,
    ])
  })

  it('answers 400 for items of different parents without a new parent', async () => {
    const menus = new MenuMemoryRepository()
    const a = await seedMenu(menus, { slug: 'a' })
    const b = await seedMenu(menus, { slug: 'b', parent: a.id })

    const result = await new AdministratorMenuReorderUseCase(
      menus,
      new I18nService(),
    ).execute({
      locale: 'pt-BR',
      items: [
        { _id: a.id, order: 0 },
        { _id: b.id, order: 1 },
      ],
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_PARAMETERS',
    })
  })

  it('answers 400 for a cycle closed through a stored parent', async () => {
    const menus = new MenuMemoryRepository()
    const a = await seedMenu(menus, { slug: 'a' })
    const b = await seedMenu(menus, { slug: 'b', parent: a.id })

    const result = await new AdministratorMenuReorderUseCase(
      menus,
      new I18nService(),
    ).execute({
      locale: 'pt-BR',
      items: [{ _id: a.id, order: 0, parent: b.id }],
    })

    expect(result.value).toMatchObject({
      status: 400,
      code: 'INVALID_PARAMETERS',
    })
    expect((await menus.detail(a.id))?.parent).toBeNull()
  })

  it('moves an item to the root with parent null', async () => {
    const menus = new MenuMemoryRepository()
    const a = await seedMenu(menus, { slug: 'a' })
    const b = await seedMenu(menus, { slug: 'b', parent: a.id })

    await new AdministratorMenuReorderUseCase(menus, new I18nService()).execute(
      {
        locale: 'pt-BR',
        items: [{ _id: b.id, order: 3, parent: null }],
      },
    )

    expect(await menus.detail(b.id)).toMatchObject({ parent: null, order: 3 })
  })

  it('answers 404 for a missing item', async () => {
    const menus = new MenuMemoryRepository()

    const result = await new AdministratorMenuReorderUseCase(
      menus,
      new I18nService(),
    ).execute({
      locale: 'pt-BR',
      items: [{ _id: '0000000000000000000000ff', order: 0 }],
    })

    expect(result.value).toMatchObject({ status: 404, code: 'MENU_NOT_FOUND' })
  })
})

describe('menus > reorder > validator', () => {
  // F3-06: each item of the batch is one query and one write; without a ceiling, the size
  // of the batch was the client's.
  function items(count: number): Array<{ _id: string; order: number }> {
    return Array.from({ length: count }, (_, index) => ({
      _id: index.toString(16).padStart(24, '0'),
      order: index,
    }))
  }

  it('accepts up to the cap and refuses above it', async () => {
    expect(
      AdministratorMenuReorderValidator.parse({
        items: items(BULK_IDS_MAX),
      }),
    ).toBeTruthy()
    expect(() =>
      AdministratorMenuReorderValidator.parse({
        items: items(BULK_IDS_MAX + 1),
      }),
    ).toThrow()
  })
})
