/**
 * Where focus goes when the confirmed action removes from the screen the element that
 * opened it (send to trash, restore, delete permanently).
 *
 * The alert returns focus to the trigger, but the trigger lives in the row that just
 * vanished (or on the screen `onBack` left), and focus fell on `<body>`:
 * keyboard users lost their position (FE-163, X-05c).
 */

/** The records list, programmatically focusable (`tabIndex={-1}`). */
export const TABLE_LIST_SELECTOR = '[data-testid="table-list-view"]'

/**
 * The row actions trigger, by attribute: its accessible name follows the locale, so
 * reading `aria-label` only matched in pt-BR (i18n.md).
 */
export const ROW_ACTIONS_SELECTOR = '[data-row-actions]'

/**
 * The actions trigger of the neighboring row (the one below, or above on the last row),
 * read **before** the action: after it the source row is no longer in the DOM.
 */
export function neighbourRowActions(from: Element | null): HTMLElement | null {
  const row = from?.closest('tr')
  const sibling = row?.nextElementSibling ?? row?.previousElementSibling
  return sibling?.querySelector<HTMLElement>(ROW_ACTIONS_SELECTOR) ?? null
}

const MAX_ATTEMPTS = 60

/**
 * Focuses `target` if it is still in the document; otherwise, the first element
 * of `fallbackSelector`. Tries for a few frames: after navigating, the target
 * screen has not mounted yet at the moment the mutation resolves.
 */
export function focusAfterRemoval(
  target: HTMLElement | null,
  fallbackSelector: string,
): void {
  let attempts = 0

  const tryFocus = (): void => {
    attempts += 1
    if (target?.isConnected) {
      target.focus()
      return
    }
    const fallback = document.querySelector<HTMLElement>(fallbackSelector)
    if (fallback) {
      fallback.focus()
      return
    }
    if (attempts < MAX_ATTEMPTS) requestAnimationFrame(tryFocus)
  }

  requestAnimationFrame(tryFocus)
}
