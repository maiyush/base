import { DatabaseIcon, WrenchIcon } from '@phosphor-icons/react'
import { describe, expect, it } from 'vitest'

import { resolvePhosphorIcon } from './phosphor-icon'

describe('resolvePhosphorIcon', () => {
  it('resolves a listed icon by name', () => {
    expect(resolvePhosphorIcon('DatabaseIcon')).toBe(DatabaseIcon)
  })

  it('falls back to the wrench for an unknown, empty or inherited name', () => {
    expect(resolvePhosphorIcon('NotAnIcon')).toBe(WrenchIcon)
    expect(resolvePhosphorIcon('')).toBe(WrenchIcon)
    expect(resolvePhosphorIcon(null)).toBe(WrenchIcon)
    expect(resolvePhosphorIcon('toString')).toBe(WrenchIcon)
  })
})
