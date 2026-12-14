import { describe, expect, it } from 'vitest'

import { toSelectItems, typedSearch } from './combobox-search'

describe('typedSearch (ROW-06h)', () => {
  it('only typing becomes a search', () => {
    expect(typedSearch('Ama', { reason: 'input-change' })).toBe('Ama')
    expect(typedSearch('Para', { reason: 'item-press' })).toBe('')
    expect(typedSearch('', { reason: 'input-clear' })).toBe('')
  })
})

describe('toSelectItems', () => {
  it('builds value and label, with the empty option first', () => {
    const items = toSelectItems(
      [{ _id: 'a1', name: 'Cliente' }],
      (field) => field._id,
      (field) => field.name,
      [{ value: '__empty__', label: 'Selecione' }],
    )

    expect(items).toEqual([
      { value: '__empty__', label: 'Selecione' },
      { value: 'a1', label: 'Cliente' },
    ])
  })
})
