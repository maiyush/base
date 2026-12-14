// @vitest-environment jsdom
import { render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { useMenuDialog } from './use-menu-return-focus'

describe('useMenuDialog', () => {
  function setup(): {
    readonly open: ReturnType<typeof vi.fn>
    readonly result: { readonly current: ReturnType<typeof useMenuDialog> }
  } {
    const open = vi.fn()
    const { result } = renderHook(() => useMenuDialog(() => ({ open })))
    return { open, result }
  }

  it('opens through the handle with no trigger', () => {
    const { open, result } = setup()
    result.current.open()
    expect(open).toHaveBeenCalledWith(null)
  })

  it('returns focus to the menu button that was open when the item was clicked', () => {
    render(
      <button
        aria-haspopup="menu"
        aria-expanded="true"
      >
        Configuracao
      </button>,
    )
    const { result } = setup()
    result.current.open()
    expect(result.current.finalFocus()).toBe(
      screen.getByRole('button', { name: 'Configuracao' }),
    )
  })

  it('falls back to the Base UI default when the menu button is gone', () => {
    const { unmount } = render(
      <button
        aria-haspopup="menu"
        aria-expanded="true"
      >
        Configuracao
      </button>,
    )
    const { result } = setup()
    result.current.open()
    unmount()
    expect(result.current.finalFocus()).toBe(true)
  })
})
