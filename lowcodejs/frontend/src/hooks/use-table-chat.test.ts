// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useTableChat } from './use-table-chat'

const state = vi.hoisted(() => ({ aiAssistantEnabled: true, canChat: true }))

vi.mock('@tanstack/react-router', () => ({
  getRouteApi: (): {
    useLoaderData: () => { aiAssistantEnabled: boolean }
  } => ({
    useLoaderData: (): { aiAssistantEnabled: boolean } => ({
      aiAssistantEnabled: state.aiAssistantEnabled,
    }),
  }),
}))

vi.mock('#/hooks/use-plane-access', () => ({
  usePlaneAccess: (): { can: () => boolean } => ({
    can: (): boolean => state.canChat,
  }),
}))

vi.mock('#/hooks/use-persisted-toggle', () => ({
  useChatSidebar: (): { open: boolean; onOpenChange: () => void } => ({
    open: false,
    onOpenChange: vi.fn(),
  }),
}))

beforeEach(() => {
  state.aiAssistantEnabled = true
  state.canChat = true
})

describe('useTableChat', () => {
  it('is enabled with the global toggle and the chat capability', () => {
    expect(renderHook(() => useTableChat()).result.current.enabled).toBe(true)
  })

  it('is disabled when the assistant is off', () => {
    state.aiAssistantEnabled = false
    expect(renderHook(() => useTableChat()).result.current.enabled).toBe(false)
  })

  it('is disabled without the chat capability', () => {
    state.canChat = false
    expect(renderHook(() => useTableChat()).result.current.enabled).toBe(false)
  })
})
