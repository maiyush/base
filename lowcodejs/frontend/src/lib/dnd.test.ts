// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import {
  DND_ANNOUNCE,
  createDragDomOrigin,
  dragData,
  moveByStep,
  moveToSlot,
  transferItem,
} from './dnd'

function item(
  id: string,
  data: Record<string, unknown> = {},
): { id: string; data: Record<string, unknown> } {
  return { id, data }
}

describe('dragData', () => {
  it('reads a text value the dragged item carries', () => {
    expect(dragData(item('a', { parentId: 'p1' }), 'parentId')).toBe('p1')
  })

  it('gives undefined for a missing key, a non-text value or no item', () => {
    expect(dragData(item('a'), 'parentId')).toBeUndefined()
    expect(dragData(item('a', { parentId: 1 }), 'parentId')).toBeUndefined()
    expect(dragData(null, 'parentId')).toBeUndefined()
  })
})

describe('moveToSlot', () => {
  const all = ['a', 'hidden', 'b', 'c']
  const visible = ['a', 'b', 'c']

  it('moves the item to where the item of that visible slot was', () => {
    expect(moveToSlot(all, visible, 'c', 0)).toEqual(['c', 'a', 'hidden', 'b'])
    expect(moveToSlot(all, visible, 'a', 2)).toEqual(['hidden', 'b', 'c', 'a'])
  })

  it('keeps the items that were not on screen in place', () => {
    expect(moveToSlot(all, visible, 'a', 1)).toEqual(['hidden', 'b', 'a', 'c'])
  })

  it('gives null when nothing changes or the slot does not exist', () => {
    expect(moveToSlot(all, visible, 'b', 1)).toBeNull()
    expect(moveToSlot(all, visible, 'b', 7)).toBeNull()
    expect(moveToSlot(all, visible, 'z', 0)).toBeNull()
  })
})

describe('moveByStep', () => {
  const all = ['a', 'hidden', 'b', 'c']
  const visible = ['a', 'b', 'c']

  it('moves the item one slot back or forward among the visible ones', () => {
    expect(moveByStep(all, visible, 'b', -1)).toEqual(['b', 'a', 'hidden', 'c'])
    expect(moveByStep(all, visible, 'b', 1)).toEqual(['a', 'hidden', 'c', 'b'])
    expect(moveByStep(visible, visible, 'a', 1)).toEqual(['b', 'a', 'c'])
  })

  it('gives null at either end or for an item that is not on screen', () => {
    expect(moveByStep(all, visible, 'a', -1)).toBeNull()
    expect(moveByStep(all, visible, 'c', 1)).toBeNull()
    expect(moveByStep(all, visible, 'hidden', 1)).toBeNull()
  })
})

describe('transferItem', () => {
  it('moves the item to the given position of the other list', () => {
    expect(transferItem(['a', 'b'], ['x', 'y'], 'b', 1)).toEqual({
      from: ['a'],
      to: ['x', 'b', 'y'],
    })
  })

  it('appends when the position is past the end, or the list is empty', () => {
    expect(transferItem(['a'], ['x'], 'a', 9)).toEqual({
      from: [],
      to: ['x', 'a'],
    })
    expect(transferItem(['a'], [], 'a', 0)).toEqual({ from: [], to: ['a'] })
  })

  it('gives null when the item is not in the source list', () => {
    expect(transferItem(['a'], ['x'], 'z', 0)).toBeNull()
  })
})

describe('DND_ANNOUNCE', () => {
  it('names the item by its label, in Portuguese', () => {
    expect(
      DND_ANNOUNCE.dropped(
        item('a', { label: 'Doing' }),
        item('b', { label: 'Done' }),
        false,
      ),
    ).toBe('"Doing" foi solto sobre "Done".')
  })

  it('falls back to a generic name when the item has no label', () => {
    expect(DND_ANNOUNCE.over(item('a'), item('b', { label: 'Done' }))).toBe(
      'o item está sobre "Done".',
    )
  })

  it('says when the item is outside or dropped outside any drop area', () => {
    expect(DND_ANNOUNCE.over(item('a', { label: 'Doing' }), null)).toBe(
      '"Doing" está fora de uma área de destino.',
    )
    expect(
      DND_ANNOUNCE.dropped(item('a', { label: 'Doing' }), null, false),
    ).toBe('"Doing" foi solto fora de uma área de destino.')
  })

  it('says the move was canceled, whatever the target', () => {
    expect(
      DND_ANNOUNCE.dropped(
        item('a', { label: 'Doing' }),
        item('b', { label: 'Done' }),
        true,
      ),
    ).toBe('Movimento cancelado. "Doing" voltou à posição original.')
  })

  it('tells how to move the item when it is picked up', () => {
    expect(DND_ANNOUNCE.pickedUp(item('a', { label: 'Doing' }))).toContain(
      'Você pegou "Doing".',
    )
  })
})

describe('DragDomOrigin', () => {
  function board(): {
    source: HTMLElement
    card: HTMLElement
    target: HTMLElement
    next: HTMLElement
  } {
    const source = document.createElement('div')
    const target = document.createElement('div')
    const card = document.createElement('div')
    const next = document.createElement('div')
    source.append(card, next)
    return { source, card, target, next }
  }

  it('puts a node moved to another column back before its old neighbor', () => {
    const { source, card, target, next } = board()
    const origin = createDragDomOrigin()
    origin.capture(card)
    target.append(card)

    origin.restore()

    expect(Array.from(source.children)).toEqual([card, next])
    expect(target.children).toHaveLength(0)
  })

  it('leaves a node that never left its column where it is', () => {
    const { source, card, next } = board()
    const origin = createDragDomOrigin()
    origin.capture(card)
    source.append(card)

    origin.restore()

    expect(Array.from(source.children)).toEqual([next, card])
  })

  it('forgets the node after restoring or clearing it', () => {
    const { source, card, target, next } = board()
    const origin = createDragDomOrigin()
    origin.capture(card)
    origin.clear()
    target.append(card)

    origin.restore()

    expect(Array.from(source.children)).toEqual([next])
    expect(target.children).toHaveLength(1)
  })

  it('does nothing without a captured element', () => {
    expect(() => createDragDomOrigin().restore()).not.toThrow()
  })
})
