// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { fromPartial } from '@total-typescript/shoehorn'
import { beforeEach, describe, expect, it } from 'vitest'

import { useChatSidebar, useFilterSidebar } from './use-persisted-toggle'

// jsdom has no `matchMedia`; the hook reads only these four members.
function mockViewport(narrow: boolean): void {
  window.matchMedia = (query: string): MediaQueryList =>
    fromPartial<MediaQueryList>({
      matches: narrow,
      media: query,
      addEventListener: (): void => undefined,
      removeEventListener: (): void => undefined,
    })
}

/** Filters and chat in separate components, as in `ListShell` and the screen. */
function mountSidebars(listKey?: string): {
  readonly filter: { readonly current: ReturnType<typeof useFilterSidebar> }
  readonly chat: { readonly current: ReturnType<typeof useChatSidebar> }
} {
  const filter = renderHook(() => useFilterSidebar(listKey)).result
  const chat = renderHook(() => useChatSidebar()).result
  return { filter, chat }
}

beforeEach(() => {
  localStorage.clear()
})

describe('filter and chat sidebars', () => {
  it('below xl, opening the chat closes the filters (and vice versa)', () => {
    mockViewport(true)
    const { filter, chat } = mountSidebars()

    act(() => filter.current.onOpenChange(true))
    expect(filter.current.open).toBe(true)

    act(() => chat.current.onOpenChange(true))
    expect(chat.current.open).toBe(true)
    expect(filter.current.open).toBe(false)
    expect(localStorage.getItem('lowcodejs:filter-sidebar:v1')).toBe('false')

    act(() => filter.current.onOpenChange(true))
    expect(filter.current.open).toBe(true)
    expect(chat.current.open).toBe(false)
  })

  it('from xl up, both stay open together', () => {
    mockViewport(false)
    const { filter, chat } = mountSidebars()

    act(() => filter.current.onOpenChange(true))
    act(() => chat.current.onOpenChange(true))
    expect(filter.current.open).toBe(true)
    expect(chat.current.open).toBe(true)
  })

  it('below xl, opening the chat closes the filters remembered per list', () => {
    mockViewport(true)
    const { filter, chat } = mountSidebars('/logs')

    act(() => filter.current.onOpenChange(true))
    expect(filter.current.open).toBe(true)

    act(() => chat.current.onOpenChange(true))
    expect(chat.current.open).toBe(true)
    expect(filter.current.open).toBe(false)
    expect(localStorage.getItem('lowcodejs:filter-sidebar:v1:/logs')).toBe(
      'false',
    )

    act(() => filter.current.onOpenChange(true))
    expect(filter.current.open).toBe(true)
    expect(chat.current.open).toBe(false)
  })

  it('opens by default where the list asks for it, until the user chooses', () => {
    mockViewport(false)
    const filter = renderHook(() =>
      useFilterSidebar('/tables/docs', true),
    ).result
    expect(filter.current.open).toBe(true)

    act(() => filter.current.onOpenChange(false))
    const again = renderHook(() =>
      useFilterSidebar('/tables/docs', true),
    ).result
    expect(again.current.open).toBe(false)
  })

  it('below xl, the default stays closed', () => {
    mockViewport(true)
    const filter = renderHook(() =>
      useFilterSidebar('/tables/docs', true),
    ).result
    expect(filter.current.open).toBe(false)
  })
})
