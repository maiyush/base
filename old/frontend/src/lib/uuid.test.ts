import { afterEach, describe, expect, it, vi } from 'vitest'

import { uuid } from '#/lib/uuid'

const V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('uuid', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('without `randomUUID` (plain http) it still generates a valid v4', () => {
    // As in the browser outside a secure context: only `getRandomValues`.
    const original = globalThis.crypto
    vi.stubGlobal('crypto', {
      getRandomValues: original.getRandomValues.bind(original),
    })

    const first = uuid()
    const second = uuid()
    expect(first).toMatch(V4)
    expect(second).not.toBe(first)
  })

  it('with `randomUUID` it uses the browser one', () => {
    expect(uuid()).toMatch(V4)
  })
})
