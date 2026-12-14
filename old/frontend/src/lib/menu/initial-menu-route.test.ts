import { describe, expect, it } from 'vitest'

import { MENU_ITEM_TYPE } from '#/lib/entity'
import { makeMenu } from '#/lib/test-factories'
import type { AdministratorMenuShowResponse } from '@lowcodejs/shared'

import { resolveInitialMenuRoute } from './initial-menu-route'

/**
 * The initial route is navigated through three paths (sidebar, account switch and
 * right after login) and two of them ended up navigating without a click. The guard
 * lives in the resolver precisely so it does not depend on all three remembering.
 */
function menu(
  overrides: Partial<AdministratorMenuShowResponse>,
): AdministratorMenuShowResponse {
  return makeMenu({
    _id: '68b0000000000000000000ff',
    name: 'Item',
    type: MENU_ITEM_TYPE.EXTERNAL,
    url: 'https://exemplo.com',
    parent: null,
    order: 0,
    // The resolver only looks at the item marked as initial; without this every case
    // would return null and the positive test would pass for the wrong reason.
    isInitial: true,
    trashed: false,
    ...overrides,
  })
}

describe('resolveInitialMenuRoute', () => {
  it('accepts the legitimate external link', () => {
    const route = resolveInitialMenuRoute([
      menu({ url: 'https://exemplo.com/painel' }),
    ])

    expect(route).toEqual({
      type: 'external',
      href: 'https://exemplo.com/painel',
    })
  })

  it('discards the item whose url runs on click', () => {
    expect(
      resolveInitialMenuRoute([menu({ url: 'javascript:alert(1)' })]),
    ).toBeNull()
  })

  it('also discards when the type is not external', () => {
    // Without the guard this fell into the `internal` branch and the whole `path` went to
    // `window.location.assign`.
    expect(
      resolveInitialMenuRoute([
        menu({ type: MENU_ITEM_TYPE.TABLE, url: 'javascript:alert(1)' }),
      ]),
    ).toBeNull()
  })

  it('discards the scheme hidden behind a control character', () => {
    expect(
      resolveInitialMenuRoute([menu({ url: 'java\tscript:alert(1)' })]),
    ).toBeNull()
  })
})
