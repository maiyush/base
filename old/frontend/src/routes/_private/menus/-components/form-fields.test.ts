import { describe, expect, it } from 'vitest'

import { makeMenu } from '#/lib/test-factories'

import { menuToFormValues } from './form-fields'

/**
 * The API only accepts an icon from the installation storage. An external icon saved
 * before that still shows in read mode, but editing discards it: resent, it
 * would block saving with an error on a field the form does not show.
 */
describe('menuToFormValues > icon', () => {
  it('discards an icon from outside the storage', () => {
    const menu = makeMenu({ icon: 'https://rastreio.example/pixel.gif' })

    expect(menuToFormValues(menu).icon).toBeNull()
  })

  it('keeps the storage icon', () => {
    const icon = 'http://localhost:3000/storage/a1b2c3.webp?expires=1'
    const menu = makeMenu({ icon })

    expect(menuToFormValues(menu).icon).toBe(icon)
  })
})
