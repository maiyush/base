// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  TABLE_LIST_SELECTOR,
  focusAfterRemoval,
  neighbourRowActions,
} from '#/lib/focus-after-removal'

function mountList(rows: number): HTMLElement {
  const list = document.createElement('div')
  list.setAttribute('data-testid', 'table-list-view')
  list.tabIndex = -1
  const body = Array.from({ length: rows }, (_, i) => {
    return `<tr><td><button aria-label="Actions" data-row-actions id="acoes-${i}"></button><button aria-label="Ações" id="gatilho-${i}"></button></td></tr>`
  }).join('')
  list.innerHTML = `<table><tbody>${body}</tbody></table>`
  document.body.append(list)
  return list
}

describe('focus-after-removal (FE-163)', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    vi.useRealTimers()
  })

  it('finds the actions trigger of the row below, and the one above on the last row, whatever the locale', () => {
    mountList(3)
    expect(neighbourRowActions(document.getElementById('gatilho-0'))?.id).toBe(
      'acoes-1',
    )
    expect(neighbourRowActions(document.getElementById('gatilho-2'))?.id).toBe(
      'acoes-1',
    )
  })

  it('without a neighbor, focus goes to the list and does not stay on the body', async () => {
    const list = mountList(1)
    const target = neighbourRowActions(document.getElementById('gatilho-0'))
    list.querySelector('tr')?.remove()

    focusAfterRemoval(target, TABLE_LIST_SELECTOR)
    await new Promise((resolve) => setTimeout(resolve, 50))

    expect(document.activeElement).toBe(list)
  })
})
