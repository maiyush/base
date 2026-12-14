// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import * as React from 'react'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { MentionList } from './mention-list'
import type { MentionListHandle } from './mention-list'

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

describe('MentionList', () => {
  it('exposes the keyboard handle through the ref prop', () => {
    const ref = React.createRef<MentionListHandle>()
    const command = vi.fn()
    render(
      <MentionList
        ref={ref}
        items={[
          { id: '1', label: 'Ana' },
          { id: '2', label: 'Bruno' },
        ]}
        query=""
        hasMore={false}
        resolvePage={vi.fn()}
        command={command}
      />,
    )

    act(() => {
      ref.current?.onKeyDown(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    })
    act(() => {
      ref.current?.onKeyDown(new KeyboardEvent('keydown', { key: 'Enter' }))
    })

    expect(command).toHaveBeenCalledWith({ id: '2', label: 'Bruno' })
  })
})
