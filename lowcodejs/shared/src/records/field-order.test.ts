import { describe, expect, it } from 'vitest'

import { FieldOrder } from './table.js'

/**
 * The native fields (Criador, Criado em...) came before the user's fields in
 * every new table: the table was born with them in front and each new field
 * went in at the end, after them.
 */
const NATIVES = new Set(['creator', 'createdAt'])
const isNative = (id: string): boolean => NATIVES.has(id)

describe('order of the native fields', () => {
  it("a new field goes in after the user's last field", () => {
    expect(
      FieldOrder.insertBeforeNatives(
        ['nome', 'creator', 'createdAt'],
        'preco',
        isNative,
      ),
    ).toEqual(['nome', 'preco', 'creator', 'createdAt'])
  })

  it('without a user field, the first one goes in front of the native ones', () => {
    expect(
      FieldOrder.insertBeforeNatives(
        ['creator', 'createdAt'],
        'nome',
        isNative,
      ),
    ).toEqual(['nome', 'creator', 'createdAt'])
  })

  it('an id already present does not duplicate', () => {
    expect(
      FieldOrder.insertBeforeNatives(['nome', 'creator'], 'nome', isNative),
    ).toEqual(['nome', 'creator'])
  })

  it('a factory order (native fields in front) goes to the end', () => {
    expect(
      FieldOrder.nativesLast(
        ['creator', 'createdAt', 'nome', 'preco'],
        isNative,
      ),
    ).toEqual(['nome', 'preco', 'creator', 'createdAt'])
  })

  it('an order arranged by hand, or without both kinds, stays as is', () => {
    expect(
      FieldOrder.nativesLast(['nome', 'creator', 'preco'], isNative),
    ).toBeNull()
    expect(FieldOrder.nativesLast(['nome', 'creator'], isNative)).toBeNull()
    expect(
      FieldOrder.nativesLast(['creator', 'createdAt'], isNative),
    ).toBeNull()
  })
})
