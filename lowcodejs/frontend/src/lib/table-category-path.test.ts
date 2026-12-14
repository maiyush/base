import { describe, expect, it } from 'vitest'

import type { Category } from '@lowcodejs/shared'

import { getCategoryPath } from './table'

// The category column shows the whole path; the leaf alone did not say
// which branch it was from.
const arvore: Array<Category> = [
  {
    id: 'a',
    label: 'Eletronicos',
    children: [
      {
        id: 'b',
        label: 'Perifericos',
        children: [{ id: 'c', label: 'Mouse', children: [] }],
      },
    ],
  },
  { id: 'd', label: 'Moveis', children: [] },
]

describe('getCategoryPath', () => {
  it('returns the labels from the root to the leaf', () => {
    expect(getCategoryPath(arvore, 'c')).toEqual([
      'Eletronicos',
      'Perifericos',
      'Mouse',
    ])
  })

  it('a root alone becomes a one-item path', () => {
    expect(getCategoryPath(arvore, 'd')).toEqual(['Moveis'])
  })

  it('an id outside the tree returns an empty list', () => {
    expect(getCategoryPath(arvore, 'x')).toEqual([])
  })
})
