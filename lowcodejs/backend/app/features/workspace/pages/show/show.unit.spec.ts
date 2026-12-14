import { MENU_ITEM_TYPE, PERMISSION_TARGET } from '@lowcodejs/shared'
import { describe, expect, it } from 'vitest'

import { MenuMemoryRepository } from '#repositories/menu/menu.memory.repository'
import I18nService from '#services/i18n/i18n.service'
import { actorOf } from '#tests/actor-fixtures'
import { menuServiceFor, seedMenu } from '#tests/menu-fixtures'

import WorkspacePageShowUseCase from './show.use-case'

const NOBODY = { kind: PERMISSION_TARGET.NOBODY, group: null }

describe('pages > show', () => {
  it('serves the page html without scripts', async () => {
    const menus = new MenuMemoryRepository()
    await seedMenu(menus, {
      slug: 'sobre',
      html: '<p>ok</p><script>alert(1)</script>',
    })

    const result = await new WorkspacePageShowUseCase(
      menuServiceFor(),
      menus,
      new I18nService(),
    ).execute({ slug: 'sobre', actor: null, locale: 'pt-BR' })

    expect(result.value).toMatchObject({ html: '<p>ok</p>' })
  })

  it('answers 404 for an item that is not a page', async () => {
    const menus = new MenuMemoryRepository()
    await seedMenu(menus, { slug: 'grupo', type: MENU_ITEM_TYPE.SEPARATOR })

    const result = await new WorkspacePageShowUseCase(
      menuServiceFor(),
      menus,
      new I18nService(),
    ).execute({ slug: 'grupo', actor: null, locale: 'pt-BR' })

    expect(result.value).toMatchObject({ status: 404, code: 'PAGE_NOT_FOUND' })
  })

  it('answers 404, not 403, under a hidden parent', async () => {
    const menus = new MenuMemoryRepository()
    const hidden = await seedMenu(menus, { slug: 'pai', visibility: NOBODY })
    await seedMenu(menus, { slug: 'sobre', parent: hidden.id })

    const result = await new WorkspacePageShowUseCase(
      menuServiceFor(),
      menus,
      new I18nService(),
    ).execute({ slug: 'sobre', actor: actorOf('user-1'), locale: 'pt-BR' })

    expect(result.value).toMatchObject({ status: 404, code: 'PAGE_NOT_FOUND' })
  })
})
