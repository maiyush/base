import { describe, expect, it } from 'vitest'

import FieldFilterService from '#services/field-filter/field-filter.service'
import { fromContainer } from '#tests/di-fixtures'

const service = fromContainer<FieldFilterService>(FieldFilterService)

const TREE = [
  {
    id: 'a',
    label: 'Artigos',
    children: [
      {
        id: 'a1',
        label: 'Metadados',
        children: [{ id: 'a11', label: 'Dublin Core', children: [] }],
      },
    ],
  },
  { id: 'l', label: 'Livros', children: [] },
]

describe('field-filter > category', () => {
  it('keeps the exact ids without subfolders', () => {
    expect(service().categoryIn('a,l', TREE, false).value).toEqual({
      $in: ['a', 'l'],
    })
  })

  it('takes the descendants of each folder with subfolders', () => {
    expect(service().categoryIn('a', TREE, true).value).toEqual({
      $in: ['a', 'a1', 'a11'],
    })
  })

  it('"__none__" matches the row without folder (null or empty list)', () => {
    expect(service().categoryIn('__none__', TREE, true).value).toEqual({
      $in: [null, []],
    })
  })

  it('refuses past the cap after the expansion', () => {
    const many = Array.from({ length: 201 }, (_, i) => `n${i}`).join(',')
    expect(service().categoryIn(many, TREE, false).isLeft()).toBe(true)
  })
})
