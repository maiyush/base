import { describe, expect, it } from 'vitest'

import { RowValues } from './row.js'

/**
 * The boundary of a value read from a row (`typescript.md` §2.1): the database
 * document arrives with no type per field, and its shape is read here, once.
 */
describe('RowValues: shape of a read value', () => {
  const at = new Date('2026-01-02T00:00:00Z')
  const row = {
    _id: '1',
    createdAt: at,
    updatedAt: at,
    trashedAt: null,
    type: 'LIKE',
    value: '4',
  }

  it('classifies each shape by kind', () => {
    expect(RowValues.shapeOf(null)).toEqual({ kind: 'empty' })
    expect(RowValues.shapeOf(at)).toEqual({ kind: 'date', value: at })
    expect(RowValues.shapeOf('a')).toEqual({ kind: 'text', value: 'a' })
    expect(RowValues.shapeOf(['a'])).toEqual({ kind: 'list', items: ['a'] })
    expect(RowValues.shapeOf(row).kind).toBe('document')
  })

  it('reference id: trimmed text or the document _id', () => {
    expect(RowValues.refIdOf(' 1 ')).toBe('1')
    expect(RowValues.refIdOf('  ')).toBeNull()
    expect(RowValues.refIdOf(row)).toBe('1')
    expect(RowValues.refIdOf(null)).toBeNull()
  })

  it('list and document', () => {
    expect(RowValues.listOf('a')).toEqual(['a'])
    expect(RowValues.listOf(['a', 'b'])).toEqual(['a', 'b'])
    expect(RowValues.documentOrNull('a')).toBeNull()
    expect(RowValues.documentOrNull(row)).toBe(row)
  })

  it('key of a populated item: text and number', () => {
    expect(RowValues.textAt(row, 'type')).toBe('LIKE')
    expect(RowValues.textAt(row, 'nada')).toBeNull()
    expect(RowValues.numberAt(row, 'value')).toBe(4)
    expect(RowValues.numberAt('solto', 'value')).toBeNaN()
  })

  it('scalars from an outside value', () => {
    expect(RowValues.nonEmptyText(' ')).toBe(' ')
    expect(RowValues.nonEmptyText('')).toBeNull()
    expect(RowValues.filledText(' ')).toBeNull()
    expect(RowValues.filledText(' a ')).toBe(' a ')
    expect(RowValues.numberOrNull(2)).toBe(2)
    expect(RowValues.numberOrNull('2')).toBeNull()
    expect(RowValues.dateOrNull(at)).toBe(at)
    expect(RowValues.dateOrNull('2026-01-02')).toBeNull()
    expect(RowValues.scalarOrNull(3)).toBe(3)
    expect(RowValues.scalarOrNull(true)).toBeNull()
    expect(RowValues.scalarText(true)).toBe('true')
    expect(RowValues.scalarText(['a'])).toBeNull()
  })

  it('lists from an outside value', () => {
    expect(RowValues.isEmpty(undefined)).toBe(true)
    expect(RowValues.isEmpty('')).toBe(true)
    expect(RowValues.isEmpty([])).toBe(true)
    expect(RowValues.isEmpty(' ')).toBe(false)
    expect(RowValues.itemsOf(null)).toEqual([null])
    expect(RowValues.itemsOf(['a'])).toEqual(['a'])
    expect(RowValues.listOrEmpty('a')).toEqual([])
    expect(RowValues.listOrNull('a')).toBeNull()
    expect(RowValues.textItems(['a', 1, null, 'b'])).toEqual(['a', 'b'])
    expect(RowValues.textItems('a')).toEqual([])
    expect(RowValues.objectItems([{ a: 1 }, 'x', null])).toEqual([{ a: 1 }])
    expect(RowValues.isList(['a'])).toBe(true)
    expect(RowValues.isList('a')).toBe(false)
  })

  it('write document as payload, without the stamped dates', () => {
    expect(
      RowValues.payloadOf({ nome: 'a', createdAt: at, itens: ['x'] }),
    ).toEqual({
      nome: 'a',
      itens: ['x'],
    })
  })
})
