import { createIsomorphicFn } from '@tanstack/react-start'
import { useEffect, useSyncExternalStore } from 'react'

import { canMatchMedia } from '#/lib/browser-support'
import {
  readStoredText,
  storeKey,
  storedKeys,
  writeStoredText,
} from '#/lib/local-store'

import { DESKTOP_BREAKPOINT } from './use-mobile'

type ToggleListener = (key: string, value: boolean) => void

// The mounted instances of each key. Filters (in `ListShell`) and chat (on the
// screen) live in different components, and closing one panel from the other
// must reach whoever is already mounted. Only the client registers: effects
// do not run on SSR.
const listeners = new Set<ToggleListener>()

// Below `xl` there is no width for two side panels plus the table: at
// 1024px both open left the table with ~180px.
const NARROW_QUERY = `(max-width: ${DESKTOP_BREAKPOINT - 1}px)`

const isNarrowViewport = createIsomorphicFn()
  .client((): boolean => {
    if (!canMatchMedia()) return false
    return window.matchMedia(NARROW_QUERY).matches
  })
  .server((): boolean => false)

// The session value, per key: unavailable storage (private tab) does not save,
// and the panel follows the click anyway.
const sessionValues = new Map<string, boolean>()

/** Saves a key's toggle and notifies all its mounted instances. */
export function setPersistedToggle(key: string, value: boolean): void {
  sessionValues.set(key, value)
  // Unavailable storage just does not write; the session state still holds.
  writeStoredText(key, String(value))
  for (const listener of listeners) listener(key, value)
}

/**
 * The key's current value: the session one, otherwise the stored one. Never
 * chosen (nothing stored, or unavailable storage) is `defaultOpen`, only from
 * `xl` up: below it the panel shares the screen with the other one.
 */
function readToggle(key: string, defaultOpen = false): boolean {
  const session = sessionValues.get(key)
  if (session !== undefined) return session
  const raw = readStoredText(key)
  if (raw === null) return defaultOpen && !isNarrowViewport()
  return raw === 'true'
}

/**
 * The open keys of a family: the key itself and those derived from it by
 * `:` (`filter-sidebar-open:/logs`). The filter is remembered per list, and the chat
 * closed only the global key, which nobody reads anymore: the list panel stayed
 * open beside the assistant.
 */
function openKeysOf(family: string): Array<string> {
  return storedKeys(
    (key) =>
      (key === family || key.startsWith(`${family}:`)) &&
      readStoredText(key) === 'true',
  )
}

/** Closes every open key of the family (`openKeysOf`). */
function closeFamily(family: string): void {
  for (const key of openKeysOf(family)) setPersistedToggle(key, false)
}

type PersistedToggleOptions = {
  /**
   * The key of another panel that closes when this one opens on a narrow screen
   * (below `xl`). Filters and assistant open together crushed the table.
   * It applies to the key's family (`openKeysOf`).
   */
  exclusiveOnNarrowWith?: string
  /** The value of whoever has not chosen yet (nothing stored), from `xl` up. */
  defaultOpen?: boolean
}

/**
 * A UI boolean that survives F5, stored in `localStorage`.
 *
 * There were two copies of this hook (filters and chat), identical except for the key,
 * plus three inline reimplementations in routes, all repeating the same key by
 * copy and paste.
 *
 * `localStorage` is a source outside React: it comes in through
 * `useSyncExternalStore`, with `false` as the server snapshot. On hydration
 * React uses the server one and then swaps to the client one, without diverging the
 * HTML (react.dev/reference/react/useSyncExternalStore, "Adding support for
 * server rendering").
 */
export function usePersistedToggle(
  key: string,
  options: PersistedToggleOptions = {},
): {
  open: boolean
  onOpenChange: (value: boolean) => void
} {
  const { exclusiveOnNarrowWith, defaultOpen = false } = options

  const open = useSyncExternalStore(
    (onChange) => {
      const listener: ToggleListener = (changedKey) => {
        if (changedKey === key) onChange()
      }
      listeners.add(listener)
      return (): void => {
        listeners.delete(listener)
      }
    },
    () => readToggle(key, defaultOpen),
    () => false,
  )

  useEffect(() => {
    // Both stored as open (from a wide screen) and the screen now narrow:
    // the first to mount stays, the other closes.
    if (
      readToggle(key, defaultOpen) &&
      exclusiveOnNarrowWith &&
      isNarrowViewport()
    ) {
      closeFamily(exclusiveOnNarrowWith)
    }
  }, [key, exclusiveOnNarrowWith, defaultOpen])

  function onOpenChange(value: boolean): void {
    setPersistedToggle(key, value)
    if (value && exclusiveOnNarrowWith && isNarrowViewport()) {
      closeFamily(exclusiveOnNarrowWith)
    }
  }

  return { open, onOpenChange }
}

const CHAT_SIDEBAR_KEY = storeKey('chat-sidebar')

const FILTER_SIDEBAR_KEY = storeKey('filter-sidebar')

/**
 * Chat panel open or closed, persisted across navigations and F5.
 * Below `xl`, opening the assistant closes the filters.
 */
export function useChatSidebar(): {
  open: boolean
  onOpenChange: (value: boolean) => void
} {
  return usePersistedToggle(CHAT_SIDEBAR_KEY, {
    exclusiveOnNarrowWith: FILTER_SIDEBAR_KEY,
  })
}

/**
 * Filters panel open or closed, persisted across navigations and F5.
 *
 * **Closed by default, and remembered per list**: `listKey` (the list
 * path) goes into the `localStorage` key. With a single key for the whole
 * app, opening the filters on `/logs` also opened them on `/menus` and `/users`, and
 * the panel's 280px pushed the table into horizontal scroll. The old global key
 * is no longer read, so whoever had it open comes back closed.
 *
 * The exception is `defaultOpen`: the Documents layout navigates through the
 * folders of the panel, and closed it hid the main path of the screen. It
 * opens until the person closes it; from then on the choice holds.
 *
 * Below `xl` the panel does not even exist (filters open in a Sheet), and opening the
 * filters closes the assistant.
 */
export function useFilterSidebar(
  listKey?: string,
  defaultOpen = false,
): {
  open: boolean
  onOpenChange: (value: boolean) => void
} {
  let key = FILTER_SIDEBAR_KEY
  if (listKey) key = storeKey('filter-sidebar', listKey)

  return usePersistedToggle(key, {
    exclusiveOnNarrowWith: CHAT_SIDEBAR_KEY,
    defaultOpen,
  })
}
