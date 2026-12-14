// @vitest-environment jsdom

import { describe, expect, it, vi } from 'vitest'

import { onActivateKey, popupKeyDown } from './popup-keys'
import type { PopupKeyEvent } from './popup-keys'

function keyEvent(target: Element): PopupKeyEvent {
  return {
    key: 'ArrowDown',
    shiftKey: false,
    defaultPrevented: false,
    target,
    currentTarget: document.createElement('div'),
    preventDefault: vi.fn(),
    preventBaseUIHandler: vi.fn(),
  }
}

describe('popupKeyDown', () => {
  it('skips the Base UI handler when the key comes from a dnd-kit handle', () => {
    const handle = document.createElement('button')
    handle.setAttribute('aria-roledescription', 'sortable')
    const event = keyEvent(handle)
    popupKeyDown()(event)
    expect(event.preventBaseUIHandler).toHaveBeenCalledOnce()
  })

  it('keeps the Base UI handler outside the handle and calls the user onKeyDown', () => {
    const onKeyDown = vi.fn()
    const event = keyEvent(document.createElement('input'))
    popupKeyDown(onKeyDown)(event)
    expect(event.preventBaseUIHandler).not.toHaveBeenCalled()
    expect(onKeyDown).toHaveBeenCalledWith(event)
  })
})

describe('popupKeyDown: Tab preso no popup', () => {
  function popup(): {
    root: HTMLDivElement
    a: HTMLButtonElement
    b: HTMLButtonElement
  } {
    const root = document.createElement('div')
    const a = document.createElement('button')
    const b = document.createElement('button')
    root.append(a, b)
    document.body.append(root)
    // jsdom does no layout: the visible filter looks at getClientRects.
    for (const el of [a, b]) {
      el.getClientRects = (): DOMRectList => {
        // DOMRectList has no constructor: jsdom's empty list gets its own
        // `length`, which is what the filter reads.
        const rects = document.createElement('div').getClientRects()
        Object.defineProperty(rects, 'length', { value: 1 })
        return rects
      }
    }
    return { root, a, b }
  }

  function tab(
    root: HTMLDivElement,
    shiftKey: boolean,
  ): { preventDefault: () => void; defaultPrevented: boolean } {
    const ev = {
      key: 'Tab',
      shiftKey,
      defaultPrevented: false,
      currentTarget: root,
      target: document.activeElement,
      preventDefault(): void {
        ev.defaultPrevented = true
      },
      preventBaseUIHandler: vi.fn(),
    }
    popupKeyDown()(ev)
    return ev
  }

  it('Tab on the last goes back to the first', () => {
    const { root, a, b } = popup()
    b.focus()
    const ev = tab(root, false)
    expect(ev.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(a)
    root.remove()
  })

  it('Shift+Tab on the first goes to the last', () => {
    const { root, a, b } = popup()
    a.focus()
    const ev = tab(root, true)
    expect(ev.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(b)
    root.remove()
  })
})

const element = new EventTarget()

describe('onActivateKey', () => {
  it('Enter and Space call the handler and hold the default', () => {
    for (const key of ['Enter', ' ']) {
      const handler = vi.fn()
      const preventDefault = vi.fn()
      onActivateKey(handler)({
        key,
        preventDefault,
        target: element,
        currentTarget: element,
      })
      expect(handler).toHaveBeenCalledOnce()
      expect(preventDefault).toHaveBeenCalledOnce()
    }
  })

  it('the other keys pass straight through', () => {
    for (const key of ['Tab', 'Escape', 'a', 'ArrowDown']) {
      const handler = vi.fn()
      const preventDefault = vi.fn()
      onActivateKey(handler)({
        key,
        preventDefault,
        target: element,
        currentTarget: element,
      })
      expect(handler).not.toHaveBeenCalled()
      expect(preventDefault).not.toHaveBeenCalled()
    }
  })

  it('ignores the key that bubbles from an inner control', () => {
    const handler = vi.fn()
    const preventDefault = vi.fn()
    onActivateKey(handler)({
      key: ' ',
      preventDefault,
      target: new EventTarget(),
      currentTarget: element,
    })
    expect(handler).not.toHaveBeenCalled()
    expect(preventDefault).not.toHaveBeenCalled()
  })
})
