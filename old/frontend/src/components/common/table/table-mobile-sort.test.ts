import { describe, expect, it } from 'vitest'

import { parseMobileSortValue } from './table-mobile-cards'

describe('parseMobileSortValue', () => {
  it('splits the key from the direction', () => {
    expect(parseMobileSortValue('order-created-at:desc')).toEqual({
      orderKey: 'order-created-at',
      direction: 'desc',
    })
  })

  it('rejects an unknown direction and a value without key', () => {
    expect(parseMobileSortValue('order-name:up')).toBeNull()
    expect(parseMobileSortValue(':asc')).toBeNull()
    expect(parseMobileSortValue('')).toBeNull()
  })
})
