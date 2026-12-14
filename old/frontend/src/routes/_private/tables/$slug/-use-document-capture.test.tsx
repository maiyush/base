// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import type { RenderHookResult } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useDocumentCapture } from './-use-document-capture'

type ProbeProps = {
  readonly enabled: boolean
  readonly label: string
}

// React itself listens on the document (`selectionchange`), so only the two
// events of the hook are counted.
function captureCalls(spy: { mock: { calls: Array<Array<unknown>> } }): number {
  return spy.mock.calls.filter(
    ([type]) => type === 'pointerdown' || type === 'keydown',
  ).length
}

function mount(
  seen: Array<string>,
  initialProps: ProbeProps,
): RenderHookResult<void, ProbeProps> {
  return renderHook(
    ({ enabled, label }: ProbeProps) =>
      useDocumentCapture(enabled, {
        onPointerDown(): void {
          seen.push(`pointer:${label}`)
        },
        onKeyDown(event: KeyboardEvent): void {
          seen.push(`key:${event.key}:${label}`)
        },
      }),
    { initialProps },
  )
}

async function pointerAndEscape(): Promise<void> {
  const user = userEvent.setup()
  await user.pointer({ keys: '[MouseLeft>]', target: document.body })
  await user.keyboard('{Escape}')
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('useDocumentCapture', () => {
  it('does not attach listeners while disabled', async () => {
    const add = vi.spyOn(document, 'addEventListener')
    const seen: Array<string> = []
    mount(seen, { enabled: false, label: 'a' })
    await pointerAndEscape()
    expect(captureCalls(add)).toBe(0)
    expect(seen).toEqual([])
  })

  it('attaches once across re-renders and calls the latest handlers', async () => {
    const add = vi.spyOn(document, 'addEventListener')
    const remove = vi.spyOn(document, 'removeEventListener')
    const seen: Array<string> = []
    const { rerender } = mount(seen, { enabled: true, label: 'first' })
    rerender({ enabled: true, label: 'second' })
    rerender({ enabled: true, label: 'third' })

    expect(captureCalls(add)).toBe(2)
    expect(captureCalls(remove)).toBe(0)

    await pointerAndEscape()
    expect(seen).toEqual(['pointer:third', 'key:Escape:third'])
  })

  it('removes the listeners when disabled and on unmount', async () => {
    const remove = vi.spyOn(document, 'removeEventListener')
    const seen: Array<string> = []
    const { rerender, unmount } = mount(seen, { enabled: true, label: 'a' })
    rerender({ enabled: false, label: 'a' })
    expect(captureCalls(remove)).toBe(2)

    await pointerAndEscape()
    expect(seen).toEqual([])

    rerender({ enabled: true, label: 'a' })
    unmount()
    expect(captureCalls(remove)).toBe(4)
  })
})
