import { describe, expect, it } from 'vitest'

import { cn } from './cn'

describe('cn with the theme font sizes', () => {
  it('keeps the text color next to a role font size', () => {
    expect(cn('text-muted-foreground', 'text-meta')).toBe(
      'text-muted-foreground text-meta',
    )
  })

  it('lets a later font size win over a role font size', () => {
    expect(cn('text-meta', 'text-xs')).toBe('text-xs')
    expect(cn('text-sm', 'text-caption')).toBe('text-caption')
  })
})

describe('cn with the theme viewport sizes', () => {
  it('lets a role size win over the base size of a component', () => {
    expect(cn('max-h-[calc(100dvh-2rem)]', 'max-h-dialog')).toBe('max-h-dialog')
    expect(cn('h-8', 'h-panel')).toBe('h-panel')
    expect(cn('sm:max-w-sm', 'sm:max-w-dialog-wide')).toBe(
      'sm:max-w-dialog-wide',
    )
  })
})

describe('cn with the theme z-index layers', () => {
  it('lets a later layer win over an earlier one', () => {
    expect(cn('z-raised', 'z-modal')).toBe('z-modal')
    expect(cn('z-10', 'z-sticky')).toBe('z-sticky')
  })
})
