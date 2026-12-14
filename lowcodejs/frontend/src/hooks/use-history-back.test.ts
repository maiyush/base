// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useHistoryBack } from './use-history-back'

const router = vi.hoisted(() => ({
  history: { canGoBack: vi.fn(), back: vi.fn() },
  navigate: vi.fn(),
}))

vi.mock('@tanstack/react-router', () => ({
  useRouter: (): typeof router => router,
}))

/**
 * The "back" of the history detail screens (`frontend.md` §11.1: the wiring
 * hook has its own test, the typecheck does not see a dropped call).
 */
describe('useHistoryBack', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('undoes the history, keeping the list search params', () => {
    router.history.canGoBack.mockReturnValue(true)
    const { result } = renderHook(() => useHistoryBack('/logs'))

    result.current()

    expect(router.history.back).toHaveBeenCalledOnce()
    expect(router.navigate).not.toHaveBeenCalled()
  })

  it('goes to the fallback on a direct entry, with no history to undo', () => {
    router.history.canGoBack.mockReturnValue(false)
    const { result } = renderHook(() => useHistoryBack('/error-logs'))

    result.current()

    expect(router.history.back).not.toHaveBeenCalled()
    expect(router.navigate).toHaveBeenCalledWith({ to: '/error-logs' })
  })
})
