import React from 'react'

/**
 * Callback ref that moves focus to the element when it appears.
 *
 * It is focus management for a field born from a user action (opening the
 * dialog, entering edit mode), instead of the `autoFocus` attribute, which the screen
 * reader treats as page-load autofocus (`jsx-a11y/no-autofocus`).
 *
 * Focuses once per element: a re-render with the same node does not steal focus
 * back, and a field that remounts (reopened dialog) gets focus again. Whoever
 * also needs the `ref` (react-hook-form's `field.ref`) calls both in the
 * same callback.
 */
export function useFocusOnMount<TElement extends HTMLElement>(): (
  element: TElement | null,
) => void {
  const focused = React.useRef<TElement | null>(null)
  return (element: TElement | null): void => {
    if (!element || element === focused.current) return
    focused.current = element
    element.focus()
  }
}
