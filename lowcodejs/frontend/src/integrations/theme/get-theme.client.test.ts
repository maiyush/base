// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  THEME_COOKIE,
  migrateLegacyTheme,
  readThemeCookie,
  subscribeThemeCookie,
  writeThemeCookie,
} from '#/integrations/theme/get-theme'
import { storeKey } from '#/lib/local-store'

function clearThemeCookie(): void {
  document.cookie = `${THEME_COOKIE}=; path=/; max-age=0`
}

describe('theme cookie in the browser', () => {
  beforeEach(() => {
    clearThemeCookie()
    localStorage.clear()
  })

  it('writes and reads the choice, notifying subscribers', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeThemeCookie(listener)

    writeThemeCookie('dark')

    expect(readThemeCookie()).toBe('dark')
    expect(document.cookie).toContain(`${THEME_COOKIE}=dark`)
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('without a cookie it follows the system (null)', () => {
    expect(readThemeCookie()).toBeNull()
  })

  it('migrates the old localStorage preference to the cookie once', () => {
    localStorage.setItem(storeKey('theme'), 'dark')

    migrateLegacyTheme()

    expect(readThemeCookie()).toBe('dark')
    expect(localStorage.getItem(storeKey('theme'))).toBeNull()
  })

  it('the old unversioned key also migrates', () => {
    localStorage.setItem('theme-preference', 'light')

    migrateLegacyTheme()

    expect(readThemeCookie()).toBe('light')
    expect(localStorage.getItem('theme-preference')).toBeNull()
  })

  it('an already written cookie wins over the old localStorage', () => {
    writeThemeCookie('light')
    localStorage.setItem(storeKey('theme'), 'dark')

    migrateLegacyTheme()

    expect(readThemeCookie()).toBe('light')
    expect(localStorage.getItem(storeKey('theme'))).toBeNull()
  })
})
