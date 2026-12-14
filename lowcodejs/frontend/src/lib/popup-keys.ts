import { targetElement } from './dom-target'

/**
 * The slice of the Base UI popup keyboard event (`React.KeyboardEvent` plus
 * `preventBaseUIHandler`) the handlers here read.
 */
export type PopupKeyEvent = {
  readonly key: string
  readonly shiftKey: boolean
  readonly defaultPrevented: boolean
  readonly target: EventTarget | null
  readonly currentTarget: HTMLElement
  preventDefault: () => void
  preventBaseUIHandler: () => void
}

const TABBABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(',')

function tabbablesOf(root: HTMLElement): Array<HTMLElement> {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter(
    (el) =>
      !el.hasAttribute('data-base-ui-focus-guard') &&
      el.getClientRects().length > 0,
  )
}

/**
 * Traps Tab inside the popup: on the last focusable, Tab goes back to the first; on the
 * first, Shift+Tab goes to the last. The Base UI focus guard let
 * focus fall on `<body>` and continue through the page behind the modal dialog
 * (X-05b, F-ACESS-006).
 */
function trapTab(event: PopupKeyEvent): void {
  if (event.key !== 'Tab' || event.defaultPrevented) return
  const items = tabbablesOf(event.currentTarget)
  if (items.length === 0) return
  const first = items[0]
  const last = items[items.length - 1]
  const active = document.activeElement
  if (event.shiftKey && (active === first || active === event.currentTarget)) {
    event.preventDefault()
    last?.focus()
    return
  }
  if (!event.shiftKey && active === last) {
    event.preventDefault()
    first?.focus()
  }
}

/**
 * Keyboard of the Base UI Dialog/Sheet popup.
 *
 * - The popup stops propagation of composite keys (arrows, Home, End), and
 *   the dnd-kit `KeyboardSensor` listens on the window: inside a popup, the
 *   keyboard drag picked the item and the arrows did not arrive (MENU-03,
 *   sort menu). Coming from a dnd-kit handle
 *   (`aria-roledescription="sortable"`), the Base UI handler is skipped.
 * - Tab stays trapped in the popup (`trapTab`).
 *
 * The component user's `onKeyDown` runs first.
 */
export function popupKeyDown<TEvent extends PopupKeyEvent>(
  onKeyDown?: (event: TEvent) => void,
): (event: TEvent) => void {
  return (event) => {
    onKeyDown?.(event)
    trapTab(event)
    if (
      targetElement(event.target)?.closest('[aria-roledescription="sortable"]')
    ) {
      event.preventBaseUIHandler()
    }
  }
}

/** The two keys that trigger a `role="button"`, as on a native `<button>`. */
const ACTIVATION_KEYS: ReadonlyArray<string> = ['Enter', ' ']

/** The slice of `React.KeyboardEvent` the handler reads. */
type ActivationEvent = {
  key: string
  preventDefault: () => void
  target: EventTarget
  currentTarget: EventTarget
}

/**
 * The `onKeyDown` of a clickable element that is not a `<button>`: Enter and Space
 * call the same click handler. `preventDefault` holds Space, which
 * without it would scroll the page.
 *
 * It only reacts when focus is on the element itself. A clickable card usually
 * has a checkbox and a menu inside, and the Space that checks the checkbox bubbles up to the
 * card: without the check, checking the row would also open the record.
 *
 * It is the pair of `tabIndex={0}` (and of `role="button"`, when there is no control
 * inside); without them the action only exists for mouse users.
 */
export function onActivateKey(
  handler: () => void,
): (event: ActivationEvent) => void {
  return (event: ActivationEvent): void => {
    if (event.target !== event.currentTarget) return
    if (!ACTIVATION_KEYS.includes(event.key)) return
    event.preventDefault()
    handler()
  }
}
