// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { isSidebarShortcut } from './sidebar-shortcut'

/**
 * The sidebar Ctrl+B sits on `window` and ran after the rich editor
 * bold: bolding closed the sidebar.
 */
function keydown(
  target: EventTarget,
  init: KeyboardEventInit,
  prevented = false,
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  })
  if (prevented) event.preventDefault()
  Object.defineProperty(event, 'target', { value: target })
  return event
}

describe('isSidebarShortcut', () => {
  it('Ctrl+B outside a field toggles the sidebar', () => {
    expect(
      isSidebarShortcut(keydown(document.body, { key: 'b', ctrlKey: true })),
    ).toBe(true)
  })

  it('Ctrl+B already handled by another (editor bold) stays with it', () => {
    const event = keydown(document.body, { key: 'b', ctrlKey: true }, true)
    expect(isSidebarShortcut(event)).toBe(false)
  })

  it('Ctrl+B inside an editable area does not toggle', () => {
    const editor = document.createElement('div')
    editor.setAttribute('contenteditable', 'true')
    const paragraph = document.createElement('p')
    editor.append(paragraph)
    document.body.append(editor)

    expect(
      isSidebarShortcut(keydown(paragraph, { key: 'b', ctrlKey: true })),
    ).toBe(false)
    expect(
      isSidebarShortcut(
        keydown(document.createElement('input'), { key: 'b', metaKey: true }),
      ),
    ).toBe(false)
  })

  it('B without a modifier does not toggle', () => {
    expect(isSidebarShortcut(keydown(document.body, { key: 'b' }))).toBe(false)
  })
})
