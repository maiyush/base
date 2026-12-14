import { describe, expect, it } from 'vitest'

import { textOf } from './text-of'

describe('textOf', () => {
  it('keeps what String() already writes for scalars, lists and dates', () => {
    const date = new Date('2026-01-02T03:04:05.000Z')

    expect(textOf('abc')).toBe('abc')
    expect(textOf(42)).toBe('42')
    expect(textOf(false)).toBe('false')
    expect(textOf(['a', 'b'])).toBe('a,b')
    expect(textOf(date)).toBe(String(date))
    expect(textOf(new URL('https://x.test/a'))).toBe('https://x.test/a')
    expect(textOf(null)).toBe('null')
    expect(textOf(undefined)).toBe('undefined')
  })

  it('writes nothing for a plain object instead of [object Object]', () => {
    expect(textOf({ label: 'x' })).toBe('')
    expect(textOf(Object.create(null))).toBe('')
  })
})
