import { targetHTMLElement } from './dom-target'

const SIDEBAR_KEYBOARD_SHORTCUT = 'b'

/**
 * Whether Ctrl/Cmd+B should open and close the sidebar.
 *
 * The listener lives on `window`, so it runs **after** whoever is on the event
 * path. In the rich editor the same shortcut is bold: Tiptap handled the
 * key, and the sidebar closed along. A key already handled (`defaultPrevented`) or
 * typed in an editable field stays with the field.
 */
export function isSidebarShortcut(event: KeyboardEvent): boolean {
  if (event.key !== SIDEBAR_KEYBOARD_SHORTCUT) return false
  if (!event.metaKey && !event.ctrlKey) return false
  if (event.defaultPrevented) return false

  const target = targetHTMLElement(event.target)
  if (!target) return true
  if (target.isContentEditable) return false
  return !target.closest('input, textarea, select, [contenteditable="true"]')
}
