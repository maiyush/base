// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { GlobalSearch } from './global-search'

vi.mock('#/hooks/use-menu-dynamic', () => ({
  useMenuDynamic: (): { menu: Array<never> } => ({ menu: [] }),
}))

vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useQuery: (): { data: undefined; isFetching: boolean } => ({
    data: undefined,
    isFetching: false,
  }),
}))

// cmdk measures the list with ResizeObserver and scrolls the active item into
// view; jsdom has neither.
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  Element.prototype.scrollIntoView = vi.fn()
})

describe('GlobalSearch shortcut', () => {
  it('opens the search with Ctrl+K through the dialog handle', async () => {
    render(<GlobalSearch />)
    expect(screen.queryByRole('dialog')).toBeNull()

    act(() => {
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    })

    expect(await screen.findByRole('dialog')).toBeTruthy()
  })

  it('leaves Ctrl+Shift+K alone', () => {
    render(<GlobalSearch />)

    act(() => {
      fireEvent.keyDown(window, { key: 'k', ctrlKey: true, shiftKey: true })
    })

    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
