// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'

import { KanbanInlineEscape } from './kanban-inline-escape'

function dispatchKey(key: string): {
  claimed: boolean
  reachedBubble: boolean
  defaultPrevented: boolean
} {
  let claimed = false
  let reachedBubble = false
  function onCapture(event: KeyboardEvent): void {
    claimed = KanbanInlineEscape.claim(event)
  }
  // The Base UI dialog listens for Esc after the capture phase.
  function onBubble(): void {
    reachedBubble = true
  }
  document.addEventListener('keydown', onCapture, true)
  document.addEventListener('keydown', onBubble)
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
  })
  document.body.dispatchEvent(event)
  document.removeEventListener('keydown', onCapture, true)
  document.removeEventListener('keydown', onBubble)
  return { claimed, reachedBubble, defaultPrevented: event.defaultPrevented }
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('KanbanInlineEscape.claim', () => {
  it('takes Esc so it never reaches the dialog', () => {
    expect(dispatchKey('Escape')).toEqual({
      claimed: true,
      reachedBubble: false,
      defaultPrevented: true,
    })
  })

  it('ignores other keys', () => {
    expect(dispatchKey('Enter')).toEqual({
      claimed: false,
      reachedBubble: true,
      defaultPrevented: false,
    })
  })

  it('leaves Esc to an open picker popup', () => {
    const popup = document.createElement('div')
    popup.dataset.slot = 'popover-content'
    document.body.append(popup)
    expect(dispatchKey('Escape')).toEqual({
      claimed: false,
      reachedBubble: true,
      defaultPrevented: false,
    })
  })
})
