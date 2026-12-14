/**
 * The chosen theme (light or dark), in a cookie (DECISIONS #46).
 *
 * A cookie, and not `localStorage`, for the same reason as the active workspace
 * (`workspace-cookie.ts`): it is the only channel that reaches the server along with the
 * document, so SSR already draws `<html>` with the right class and the page
 * does not flash. Without a cookie, `null`: it follows the system, and CSS resolves it
 * (`prefers-color-scheme` in the `dark` variant of `styles.css`), also without
 * any script before paint.
 *
 * Read on SSR through `getCookie` (_doc-lib/tanstack-start.md#guide/authentication-server-primitives,
 * https://tanstack.com/start/latest/docs/framework/react/guide/authentication-server-primitives);
 * the server branch and its import are removed from the browser bundle
 * (_doc-lib/tanstack-start.md#guide/environment-functions).
 */

import { createIsomorphicFn } from '@tanstack/react-start'
import { getCookie } from '@tanstack/react-start/server'

import { readCookie, writePreferenceCookie } from '#/lib/cookie'
import {
  migrateLegacyKeys,
  readStoredText,
  removeStored,
  storeKey,
} from '#/lib/local-store'

export type Theme = 'dark' | 'light'

export const THEME_COOKIE = 'theme'

/** Only the two values that exist; the rest (missing, hand-edited) is "system". */
function asTheme(value: string | null | undefined): Theme | null {
  if (value === 'dark' || value === 'light') return value
  return null
}

/** The theme chosen in this browser, or `null` (follows the system). */
export const readThemeCookie = createIsomorphicFn()
  .client((): Theme | null =>
    asTheme(readCookie(document.cookie, THEME_COOKIE)),
  )
  .server((): Theme | null => asTheme(getCookie(THEME_COOKIE)))

/** `document.cookie` emits no event: the writer notifies the subscribers. */
const listeners = new Set<() => void>()

export function subscribeThemeCookie(listener: () => void): () => void {
  listeners.add(listener)
  return (): void => {
    listeners.delete(listener)
  }
}

export function writeThemeCookie(theme: Theme): void {
  writePreferenceCookie(THEME_COOKIE, theme)
  for (const listener of listeners) listener()
}

/**
 * Whoever already had the choice in `localStorage` (the versioned key or the old
 * `theme-preference`) moves to the cookie once; an already written cookie wins.
 * The key leaves `localStorage` in any case.
 */
export function migrateLegacyTheme(): void {
  const key = storeKey('theme')
  migrateLegacyKeys()
  const stored = asTheme(readStoredText(key))
  if (stored && readThemeCookie() === null) writeThemeCookie(stored)
  removeStored(key)
}
