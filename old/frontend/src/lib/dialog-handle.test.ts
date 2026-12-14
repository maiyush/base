// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'

import { keepOpenOnPressIn } from './dialog-handle'

function details(
  reason: string,
  target: EventTarget | null,
): {
  reason: string
  event: Event
  trigger: Element | undefined
  cancel: () => void
} {
  const event = new Event('pointerdown')
  Object.defineProperty(event, 'target', { value: target })
  return { reason, event, trigger: undefined, cancel: vi.fn() }
}

describe('keepOpenOnPressIn', () => {
  const onOpenChange = keepOpenOnPressIn('[data-slot="combobox-popup"]')

  function element(html: string, selector: string): Element {
    document.body.innerHTML = html
    const found = document.querySelector(selector)
    if (!found) throw new Error(`fixture without ${selector}`)
    return found
  }

  it('cancels the outside press that lands in a portal of the content', () => {
    const option = element(
      '<div data-slot="combobox-popup"><span id="option"></span></div>',
      '#option',
    )
    const change = details('outside-press', option)

    onOpenChange(false, change)

    expect(change.cancel).toHaveBeenCalled()
  })

  it('lets the sheet overlay close the dialog', () => {
    const overlay = element(
      '<div data-slot="sheet-overlay"><div data-slot="combobox-popup"><i id="x"></i></div></div>',
      '#x',
    )
    const change = details('outside-press', overlay)

    onOpenChange(false, change)

    expect(change.cancel).not.toHaveBeenCalled()
  })

  it('ignores opening, other reasons and presses elsewhere', () => {
    const outside = element('<p id="out"></p>', '#out')
    const elsewhere = details('outside-press', outside)
    const escape = details('escape-key', outside)
    const opening = details('outside-press', outside)

    onOpenChange(false, elsewhere)
    onOpenChange(false, escape)
    onOpenChange(true, opening)

    expect(elsewhere.cancel).not.toHaveBeenCalled()
    expect(escape.cancel).not.toHaveBeenCalled()
    expect(opening.cancel).not.toHaveBeenCalled()
  })
})
