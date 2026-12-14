import { describe, expect, it } from 'vitest'

import { FieldInput } from './field.js'
import { RowValues } from './row.js'

/**
 * The backend's named boundaries (`typescript.md` §2.1): the value shape is
 * read here, and the entity and the use-case get the result.
 */
describe('FieldInput: body defaultValue and group', () => {
  it('default as a list or text, with the empty one normalized', () => {
    expect(FieldInput.defaultList('a')).toEqual(['a'])
    expect(FieldInput.defaultList([])).toBeNull()
    expect(FieldInput.defaultText(['x', 'y'])).toBe('x')
    expect(FieldInput.defaultText('')).toBeNull()
    expect(FieldInput.isSameDefault(null, [])).toBe(true)
    expect(FieldInput.isSameDefault('', 'a')).toBe(false)
    expect(FieldInput.isSameDefault(['a'], ['a'])).toBe(true)
    expect(FieldInput.isSameDefault('a', ['a'])).toBe(false)
  })

  it('group by the loose slug or by the object', () => {
    expect(FieldInput.groupRef('g')).toEqual({ slug: 'g' })
    expect(FieldInput.groupRef({ slug: 'g', _id: null })).toEqual({
      slug: 'g',
    })
    expect(FieldInput.groupSlug(undefined)).toBeNull()
  })
})

describe('RowValues: readers of a read value', () => {
  it('filled, text and texts', () => {
    expect(RowValues.isFilled('  ')).toBe(false)
    expect(RowValues.isFilled([])).toBe(false)
    expect(RowValues.isFilled('a')).toBe(true)
    expect(RowValues.text(['a'])).toBe('')
    expect(RowValues.textOrNull(null)).toBeNull()
    expect(RowValues.texts(['a'])).toEqual(['a'])
    const users = [{ _id: '1', name: 'x', email: 'x@x.io' }]
    expect(RowValues.texts(users)).toEqual([])
  })

  it('a JSON list stored as text, and the loose text as an item', () => {
    expect(RowValues.storedTexts('["a@x.io", 1]')).toEqual(['a@x.io'])
    expect(RowValues.storedTexts('[quebrado')).toEqual(['[quebrado'])
    expect(RowValues.storedTexts('b@x.io')).toEqual(['b@x.io'])
  })

  it('ids of a raw or populated reference', () => {
    expect(RowValues.refIds([' a ', ''])).toEqual(['a'])
    const users = [{ _id: 'b', name: 'B', email: 'b@x.io' }]
    expect(RowValues.refIds(users)).toEqual(['b'])
    expect(RowValues.refIds('a')).toEqual([])
  })
})
