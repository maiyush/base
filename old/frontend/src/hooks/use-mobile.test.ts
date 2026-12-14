// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useShortcutModifier } from './use-mobile'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useShortcutModifier', () => {
  it('shows ⌘ on a Mac keyboard', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')

    const { result } = renderHook(() => useShortcutModifier())

    expect(result.current).toBe('⌘')
  })

  it('shows Ctrl elsewhere', () => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue('Win32')

    const { result } = renderHook(() => useShortcutModifier())

    expect(result.current).toBe('Ctrl')
  })
})
