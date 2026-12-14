// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { blocksCardDrag } from './kanban-card'

/**
 * A card as the board draws it: the "Abrir" overlay covers the whole card,
 * and the card's own actions (dates, members, move) sit on top of it.
 */
function card(): {
  open: HTMLButtonElement
  ownAction: HTMLButtonElement
  text: HTMLParagraphElement
} {
  const root = document.createElement('div')
  const open = document.createElement('button')
  open.setAttribute('data-card-open', '')
  const ownAction = document.createElement('button')
  const text = document.createElement('p')
  root.append(open, ownAction, text)
  return { open, ownAction, text }
}

describe('blocksCardDrag', () => {
  it('lets the card drag from the "Abrir" overlay, which covers the card', () => {
    expect(blocksCardDrag(card().open)).toBe(false)
  })

  it('lets the card drag from plain content', () => {
    expect(blocksCardDrag(card().text)).toBe(false)
  })

  it("keeps the card's own buttons (dates, members, move) clickable", () => {
    expect(blocksCardDrag(card().ownAction)).toBe(true)
  })
})
