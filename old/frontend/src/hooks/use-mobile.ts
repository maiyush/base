import * as React from 'react'

const MOBILE_BREAKPOINT = 768

/** Tailwind `lg`: below it the expanded sidebar squeezes the table. */
export const TABLET_BREAKPOINT = 1024

/** Tailwind `xl`: below it the filters panel becomes a Sheet. */
export const DESKTOP_BREAKPOINT = 1280

function subscribeResize(onChange: () => void): () => void {
  window.addEventListener('resize', onChange)
  return (): void => window.removeEventListener('resize', onChange)
}

/**
 * Whether the window is narrower than `breakpoint` (px).
 *
 * On the server and on the first hydration render it answers `false` (desktop):
 * the same default `useIsMobile` always had.
 */
export function useIsBelow(breakpoint: number): boolean {
  return React.useSyncExternalStore(
    subscribeResize,
    () => window.innerWidth < breakpoint,
    () => false,
  )
}

export function useIsMobile(): boolean {
  return useIsBelow(MOBILE_BREAKPOINT)
}

function subscribeNothing(): () => void {
  return (): void => {}
}

/**
 * Whether the keyboard is a Mac one, so the shortcut hint shows ⌘ instead of Ctrl. On
 * the server there is no `navigator`: it answers `false` (Ctrl), and hydration fixes it.
 */
export function useIsMac(): boolean {
  return React.useSyncExternalStore(
    subscribeNothing,
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  )
}

/**
 * The modifier shown in shortcut hints: `⌘` on a Mac keyboard, `Ctrl`
 * elsewhere. The components of `ui/` take it as a prop, since they do not
 * read app hooks.
 */
export function useShortcutModifier(): '⌘' | 'Ctrl' {
  const isMac = useIsMac()
  if (isMac) return '⌘'
  return 'Ctrl'
}
