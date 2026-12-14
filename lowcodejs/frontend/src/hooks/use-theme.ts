import { useEffect, useSyncExternalStore } from 'react'

import {
  migrateLegacyTheme,
  readThemeCookie,
  subscribeThemeCookie,
  writeThemeCookie,
} from '#/integrations/theme/get-theme'
import type { Theme } from '#/integrations/theme/get-theme'

const OPPOSITE = { dark: 'light', light: 'dark' } as const satisfies Record<
  Theme,
  Theme
>

const BY_SYSTEM_DARK = { true: 'dark', false: 'light' } as const

/**
 * The chosen theme (`null` follows the system) and the button that toggles it.
 *
 * The same value on both sides of hydration: SSR reads the request cookie and the
 * browser `document.cookie`, which is the same cookie. Nothing is written on
 * mount: without a click, it keeps following the system.
 */
export function useTheme(): { theme: Theme | null; toggleTheme: () => void } {
  const theme = useSyncExternalStore(
    subscribeThemeCookie,
    readThemeCookie,
    readThemeCookie,
  )

  useEffect(() => {
    migrateLegacyTheme()
  }, [])

  const toggleTheme = (): void => {
    let current = theme
    if (current === null) {
      const systemDark = window.matchMedia(
        '(prefers-color-scheme: dark)',
      ).matches
      current = BY_SYSTEM_DARK[`${systemDark}`]
    }
    writeThemeCookie(OPPOSITE[current])
  }

  return { theme, toggleTheme }
}
