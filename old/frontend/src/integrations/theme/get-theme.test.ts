import { beforeEach, describe, expect, it, vi } from 'vitest'

import { THEME_COOKIE, readThemeCookie } from '#/integrations/theme/get-theme'

const cookies = new Map<string, string>()

vi.mock('@tanstack/react-start/server', () => ({
  getCookie: (name: string): string | undefined => cookies.get(name),
}))

describe('readThemeCookie on the server (SSR)', () => {
  beforeEach(() => cookies.clear())

  it('reads the chosen theme from the request cookie', () => {
    cookies.set(THEME_COOKIE, 'dark')
    expect(readThemeCookie()).toBe('dark')

    cookies.set(THEME_COOKIE, 'light')
    expect(readThemeCookie()).toBe('light')
  })

  it('without a cookie, or with an odd value, it follows the system (null)', () => {
    expect(readThemeCookie()).toBeNull()

    cookies.set(THEME_COOKIE, 'roxo')
    expect(readThemeCookie()).toBeNull()
  })
})
